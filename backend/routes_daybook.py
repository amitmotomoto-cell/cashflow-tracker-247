from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional
import uuid
from datetime import datetime, timezone

from db import db
from auth import get_current_user, require_roles
from audit import create_audit_log

daybook_router = APIRouter()


# ============ HELPERS ============
async def recalculate_daybook(daybook_id):
    emi_lines = await db.collection_emi_lines.find({"day_book_id": daybook_id}, {"_id": 0, "actual_amount": 1}).to_list(10000)
    emi_total = sum(l.get("actual_amount", 0) or 0 for l in emi_lines)

    other_lines = await db.collection_other_lines.find({"day_book_id": daybook_id}, {"_id": 0, "amount": 1}).to_list(10000)
    other_total = sum(l.get("amount", 0) or 0 for l in other_lines)

    system_collections = round(emi_total + other_total, 2)

    deposits = await db.deposit_lines.find({"day_book_id": daybook_id}, {"_id": 0, "amount": 1}).to_list(10000)
    system_deposits = round(sum(d.get("amount", 0) or 0 for d in deposits), 2)

    outflows = await db.outflow_vouchers.find({"day_book_id": daybook_id}, {"_id": 0, "amount": 1}).to_list(10000)
    system_outflows = round(sum(o.get("amount", 0) or 0 for o in outflows), 2)

    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        return
    opening = daybook.get("opening_balance", 0) or 0
    user_closing = daybook.get("user_closing", 0) or 0
    system_closing = round(opening + system_collections - system_deposits - system_outflows, 2)
    diff = round(system_closing - user_closing, 2) if user_closing else 0

    denom = await db.denominations.find_one({"day_book_id": daybook_id}, {"_id": 0})
    if not denom and user_closing == 0:
        status = "RED"
    elif not denom:
        status = "RED"
    elif abs(diff) > 0.01:
        status = "AMBER"
    else:
        status = "GREEN"

    await db.day_books.update_one({"id": daybook_id}, {"$set": {
        "system_collections": system_collections,
        "system_deposits": system_deposits,
        "system_outflows": system_outflows,
        "system_closing": system_closing,
        "diff_amount": diff,
        "status": status
    }})


def check_branch_access(user, office_id):
    if user["role"] == "BRANCH_USER" and user.get("office_id") != office_id:
        raise HTTPException(status_code=403, detail="Access denied to this branch")


def check_can_write(user):
    if user["role"] in ["AUDITOR", "HO"]:
        raise HTTPException(status_code=403, detail="View-only access")


# ============ DAY BOOK ROUTES ============
class DayBookCreate(BaseModel):
    office_id: str
    date: str
    opening_balance: float = 0


class DayBookUpdate(BaseModel):
    opening_balance: Optional[float] = None
    user_closing: Optional[float] = None


@daybook_router.get("/daybooks")
async def list_daybooks(office_id: Optional[str] = None, date_from: Optional[str] = None, date_to: Optional[str] = None, status: Optional[str] = None, user=Depends(get_current_user)):
    query = {}
    if user["role"] == "BRANCH_USER":
        query["office_id"] = user["office_id"]
    elif office_id:
        query["office_id"] = office_id
    if date_from:
        query.setdefault("date", {})["$gte"] = date_from
    if date_to:
        query.setdefault("date", {})["$lte"] = date_to
    if status:
        query["status"] = status
    daybooks = await db.day_books.find(query, {"_id": 0}).sort("date", -1).to_list(1000)
    offices = {o["id"]: o for o in await db.offices.find({}, {"_id": 0}).to_list(1000)}
    for d in daybooks:
        office = offices.get(d.get("office_id", ""), {})
        d["office_name"] = office.get("name", "")
        d["office_code"] = office.get("code", "")
    return daybooks


@daybook_router.post("/daybooks")
async def create_daybook(data: DayBookCreate, user=Depends(get_current_user)):
    check_can_write(user)
    if user["role"] == "BRANCH_USER":
        if user.get("office_id") != data.office_id:
            raise HTTPException(status_code=403, detail="Can only create daybook for own branch")

    existing = await db.day_books.find_one({"office_id": data.office_id, "date": data.date}, {"_id": 0})
    if existing:
        return existing

    # Auto-detect opening balance from previous day
    opening = data.opening_balance
    if opening == 0:
        prev = await db.day_books.find_one(
            {"office_id": data.office_id, "date": {"$lt": data.date}},
            {"_id": 0},
            sort=[("date", -1)]
        )
        if prev:
            opening = prev.get("system_closing", 0) or prev.get("user_closing", 0)

    daybook = {
        "id": str(uuid.uuid4()),
        "office_id": data.office_id,
        "date": data.date,
        "opening_balance": opening,
        "system_collections": 0,
        "system_deposits": 0,
        "system_outflows": 0,
        "system_closing": opening,
        "user_closing": 0,
        "diff_amount": 0,
        "status": "RED",
        "created_by": user["id"],
        "locked": False,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.day_books.insert_one(daybook)
    daybook.pop("_id", None)
    await create_audit_log("day_book", daybook["id"], "CREATE", None, daybook, user)
    return daybook


@daybook_router.get("/daybooks/{daybook_id}")
async def get_daybook(daybook_id: str, user=Depends(get_current_user)):
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])
    office = await db.offices.find_one({"id": daybook["office_id"]}, {"_id": 0})
    daybook["office_name"] = office.get("name", "") if office else ""
    daybook["office_code"] = office.get("code", "") if office else ""
    return daybook


@daybook_router.put("/daybooks/{daybook_id}")
async def update_daybook(daybook_id: str, data: DayBookUpdate, user=Depends(get_current_user)):
    check_can_write(user)
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])

    update = {}
    if data.opening_balance is not None:
        update["opening_balance"] = data.opening_balance
    if data.user_closing is not None:
        update["user_closing"] = data.user_closing

    if update:
        await db.day_books.update_one({"id": daybook_id}, {"$set": update})
        await create_audit_log("day_book", daybook_id, "UPDATE", daybook, {**daybook, **update}, user)
        await recalculate_daybook(daybook_id)
    updated = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    return updated


@daybook_router.post("/daybooks/{daybook_id}/close")
async def close_daybook(daybook_id: str, user=Depends(get_current_user)):
    check_can_write(user)
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])
    await db.day_books.update_one({"id": daybook_id}, {"$set": {"locked": True}})
    await create_audit_log("day_book", daybook_id, "CLOSE", daybook, {**daybook, "locked": True}, user)
    return {"message": "Day book closed"}


# ============ EMI COLLECTION ROUTES ============
class EMICollectionCreate(BaseModel):
    sr_no: int = 0
    date: str = ""
    day: str = ""
    ro_name: str = ""
    center_no: str = ""
    center_name: str = ""
    loan_id: str = ""
    client_name: str = ""
    receipt_no: str = ""
    expected_amount: float = 0
    actual_amount: float = 0


@daybook_router.get("/daybooks/{daybook_id}/collections/emi")
async def list_emi_collections(daybook_id: str, user=Depends(get_current_user)):
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])
    lines = await db.collection_emi_lines.find({"day_book_id": daybook_id}, {"_id": 0}).to_list(10000)
    return lines


@daybook_router.post("/daybooks/{daybook_id}/collections/emi")
async def create_emi_collection(daybook_id: str, data: EMICollectionCreate, user=Depends(get_current_user)):
    check_can_write(user)
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])
    if daybook.get("locked"):
        raise HTTPException(status_code=400, detail="Day book is locked")

    line = {
        "id": str(uuid.uuid4()),
        "day_book_id": daybook_id,
        **data.model_dump(),
        "status": "DRAFT",
        "verified_by": None,
        "verified_at": None,
        "created_by": user["id"],
        "updated_by": None,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.collection_emi_lines.insert_one(line)
    line.pop("_id", None)
    await create_audit_log("collection_emi", line["id"], "CREATE", None, line, user)
    await recalculate_daybook(daybook_id)
    return line


@daybook_router.put("/collections/emi/{line_id}")
async def update_emi_collection(line_id: str, data: EMICollectionCreate, user=Depends(get_current_user)):
    check_can_write(user)
    line = await db.collection_emi_lines.find_one({"id": line_id}, {"_id": 0})
    if not line:
        raise HTTPException(status_code=404, detail="EMI collection not found")
    if line.get("status") == "VERIFIED" and user["role"] != "ADMIN":
        raise HTTPException(status_code=400, detail="Verified records cannot be edited")
    daybook = await db.day_books.find_one({"id": line["day_book_id"]}, {"_id": 0})
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])

    update = data.model_dump()
    update["updated_by"] = user["id"]
    await db.collection_emi_lines.update_one({"id": line_id}, {"$set": update})
    await create_audit_log("collection_emi", line_id, "UPDATE", line, {**line, **update}, user)
    await recalculate_daybook(line["day_book_id"])
    updated = await db.collection_emi_lines.find_one({"id": line_id}, {"_id": 0})
    return updated


@daybook_router.delete("/collections/emi/{line_id}")
async def delete_emi_collection(line_id: str, user=Depends(get_current_user)):
    check_can_write(user)
    line = await db.collection_emi_lines.find_one({"id": line_id}, {"_id": 0})
    if not line:
        raise HTTPException(status_code=404, detail="EMI collection not found")
    if line.get("status") == "VERIFIED" and user["role"] != "ADMIN":
        raise HTTPException(status_code=400, detail="Verified records cannot be deleted")
    daybook = await db.day_books.find_one({"id": line["day_book_id"]}, {"_id": 0})
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])

    await db.collection_emi_lines.delete_one({"id": line_id})
    await create_audit_log("collection_emi", line_id, "DELETE", line, None, user)
    await recalculate_daybook(line["day_book_id"])
    return {"message": "Deleted"}


@daybook_router.post("/collections/emi/{line_id}/verify")
async def verify_emi_collection(line_id: str, user=Depends(get_current_user)):
    check_can_write(user)
    line = await db.collection_emi_lines.find_one({"id": line_id}, {"_id": 0})
    if not line:
        raise HTTPException(status_code=404, detail="EMI collection not found")
    if line.get("status") == "VERIFIED":
        raise HTTPException(status_code=400, detail="Already verified")
    daybook = await db.day_books.find_one({"id": line["day_book_id"]}, {"_id": 0})
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])

    now = datetime.now(timezone.utc).isoformat()
    await db.collection_emi_lines.update_one({"id": line_id}, {"$set": {
        "status": "VERIFIED", "verified_by": user["id"], "verified_at": now
    }})
    await create_audit_log("collection_emi", line_id, "VERIFY", line, {**line, "status": "VERIFIED"}, user)
    updated = await db.collection_emi_lines.find_one({"id": line_id}, {"_id": 0})
    return updated


@daybook_router.post("/collections/emi/{line_id}/unverify")
async def unverify_emi_collection(line_id: str, user=Depends(require_roles("ADMIN"))):
    line = await db.collection_emi_lines.find_one({"id": line_id}, {"_id": 0})
    if not line:
        raise HTTPException(status_code=404, detail="EMI collection not found")
    await db.collection_emi_lines.update_one({"id": line_id}, {"$set": {
        "status": "DRAFT", "verified_by": None, "verified_at": None
    }})
    await create_audit_log("collection_emi", line_id, "UNVERIFY", line, {**line, "status": "DRAFT"}, user)
    updated = await db.collection_emi_lines.find_one({"id": line_id}, {"_id": 0})
    return updated


# ============ OTHER COLLECTION ROUTES ============
class OtherCollectionCreate(BaseModel):
    sr_no: int = 0
    date: str = ""
    day: str = ""
    form: str = ""
    receipt_no: str = ""
    amount: float = 0


@daybook_router.get("/daybooks/{daybook_id}/collections/other")
async def list_other_collections(daybook_id: str, user=Depends(get_current_user)):
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])
    lines = await db.collection_other_lines.find({"day_book_id": daybook_id}, {"_id": 0}).to_list(10000)
    return lines


@daybook_router.post("/daybooks/{daybook_id}/collections/other")
async def create_other_collection(daybook_id: str, data: OtherCollectionCreate, user=Depends(get_current_user)):
    check_can_write(user)
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])
    if daybook.get("locked"):
        raise HTTPException(status_code=400, detail="Day book is locked")

    line = {
        "id": str(uuid.uuid4()),
        "day_book_id": daybook_id,
        **data.model_dump(),
        "status": "DRAFT",
        "verified_by": None,
        "verified_at": None,
        "created_by": user["id"],
        "updated_by": None,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.collection_other_lines.insert_one(line)
    line.pop("_id", None)
    await create_audit_log("collection_other", line["id"], "CREATE", None, line, user)
    await recalculate_daybook(daybook_id)
    return line


@daybook_router.put("/collections/other/{line_id}")
async def update_other_collection(line_id: str, data: OtherCollectionCreate, user=Depends(get_current_user)):
    check_can_write(user)
    line = await db.collection_other_lines.find_one({"id": line_id}, {"_id": 0})
    if not line:
        raise HTTPException(status_code=404, detail="Other collection not found")
    if line.get("status") == "VERIFIED" and user["role"] != "ADMIN":
        raise HTTPException(status_code=400, detail="Verified records cannot be edited")
    daybook = await db.day_books.find_one({"id": line["day_book_id"]}, {"_id": 0})
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])

    update = data.model_dump()
    update["updated_by"] = user["id"]
    await db.collection_other_lines.update_one({"id": line_id}, {"$set": update})
    await create_audit_log("collection_other", line_id, "UPDATE", line, {**line, **update}, user)
    await recalculate_daybook(line["day_book_id"])
    updated = await db.collection_other_lines.find_one({"id": line_id}, {"_id": 0})
    return updated


@daybook_router.delete("/collections/other/{line_id}")
async def delete_other_collection(line_id: str, user=Depends(get_current_user)):
    check_can_write(user)
    line = await db.collection_other_lines.find_one({"id": line_id}, {"_id": 0})
    if not line:
        raise HTTPException(status_code=404, detail="Other collection not found")
    if line.get("status") == "VERIFIED" and user["role"] != "ADMIN":
        raise HTTPException(status_code=400, detail="Verified records cannot be deleted")
    daybook = await db.day_books.find_one({"id": line["day_book_id"]}, {"_id": 0})
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])

    await db.collection_other_lines.delete_one({"id": line_id})
    await create_audit_log("collection_other", line_id, "DELETE", line, None, user)
    await recalculate_daybook(line["day_book_id"])
    return {"message": "Deleted"}


@daybook_router.post("/collections/other/{line_id}/verify")
async def verify_other_collection(line_id: str, user=Depends(get_current_user)):
    check_can_write(user)
    line = await db.collection_other_lines.find_one({"id": line_id}, {"_id": 0})
    if not line:
        raise HTTPException(status_code=404, detail="Other collection not found")
    if line.get("status") == "VERIFIED":
        raise HTTPException(status_code=400, detail="Already verified")
    daybook = await db.day_books.find_one({"id": line["day_book_id"]}, {"_id": 0})
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])

    now = datetime.now(timezone.utc).isoformat()
    await db.collection_other_lines.update_one({"id": line_id}, {"$set": {
        "status": "VERIFIED", "verified_by": user["id"], "verified_at": now
    }})
    await create_audit_log("collection_other", line_id, "VERIFY", line, {**line, "status": "VERIFIED"}, user)
    updated = await db.collection_other_lines.find_one({"id": line_id}, {"_id": 0})
    return updated


@daybook_router.post("/collections/other/{line_id}/unverify")
async def unverify_other_collection(line_id: str, user=Depends(require_roles("ADMIN"))):
    line = await db.collection_other_lines.find_one({"id": line_id}, {"_id": 0})
    if not line:
        raise HTTPException(status_code=404, detail="Other collection not found")
    await db.collection_other_lines.update_one({"id": line_id}, {"$set": {
        "status": "DRAFT", "verified_by": None, "verified_at": None
    }})
    await create_audit_log("collection_other", line_id, "UNVERIFY", line, {**line, "status": "DRAFT"}, user)
    updated = await db.collection_other_lines.find_one({"id": line_id}, {"_id": 0})
    return updated


# ============ DEPOSIT ROUTES ============
class DepositCreate(BaseModel):
    deposit_to: str = ""
    deposit_with: str = ""
    amount: float = 0
    reference_no: str = ""
    remarks: str = ""


@daybook_router.get("/daybooks/{daybook_id}/deposits")
async def list_deposits(daybook_id: str, user=Depends(get_current_user)):
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])
    lines = await db.deposit_lines.find({"day_book_id": daybook_id}, {"_id": 0}).to_list(10000)
    return lines


@daybook_router.post("/daybooks/{daybook_id}/deposits")
async def create_deposit(daybook_id: str, data: DepositCreate, user=Depends(get_current_user)):
    check_can_write(user)
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])
    if daybook.get("locked"):
        raise HTTPException(status_code=400, detail="Day book is locked")

    line = {
        "id": str(uuid.uuid4()),
        "day_book_id": daybook_id,
        **data.model_dump(),
        "attachment_url": "",
        "created_by": user["id"],
        "updated_by": None,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.deposit_lines.insert_one(line)
    line.pop("_id", None)
    await create_audit_log("deposit", line["id"], "CREATE", None, line, user)
    await recalculate_daybook(daybook_id)
    return line


@daybook_router.put("/deposits/{line_id}")
async def update_deposit(line_id: str, data: DepositCreate, user=Depends(get_current_user)):
    check_can_write(user)
    line = await db.deposit_lines.find_one({"id": line_id}, {"_id": 0})
    if not line:
        raise HTTPException(status_code=404, detail="Deposit not found")
    daybook = await db.day_books.find_one({"id": line["day_book_id"]}, {"_id": 0})
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])

    update = data.model_dump()
    update["updated_by"] = user["id"]
    await db.deposit_lines.update_one({"id": line_id}, {"$set": update})
    await create_audit_log("deposit", line_id, "UPDATE", line, {**line, **update}, user)
    await recalculate_daybook(line["day_book_id"])
    updated = await db.deposit_lines.find_one({"id": line_id}, {"_id": 0})
    return updated


@daybook_router.delete("/deposits/{line_id}")
async def delete_deposit(line_id: str, user=Depends(get_current_user)):
    check_can_write(user)
    line = await db.deposit_lines.find_one({"id": line_id}, {"_id": 0})
    if not line:
        raise HTTPException(status_code=404, detail="Deposit not found")
    daybook = await db.day_books.find_one({"id": line["day_book_id"]}, {"_id": 0})
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])

    await db.deposit_lines.delete_one({"id": line_id})
    await create_audit_log("deposit", line_id, "DELETE", line, None, user)
    await recalculate_daybook(line["day_book_id"])
    return {"message": "Deleted"}


# ============ OUTFLOW VOUCHER ROUTES ============
class OutflowCreate(BaseModel):
    type: str = "PAYMENT"
    voucher_no: str = ""
    payee: str = ""
    purpose_head: str = ""
    amount: float = 0
    mode: str = "Cash"
    remarks: str = ""


@daybook_router.get("/daybooks/{daybook_id}/outflows")
async def list_outflows(daybook_id: str, user=Depends(get_current_user)):
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])
    lines = await db.outflow_vouchers.find({"day_book_id": daybook_id}, {"_id": 0}).to_list(10000)
    return lines


@daybook_router.post("/daybooks/{daybook_id}/outflows")
async def create_outflow(daybook_id: str, data: OutflowCreate, user=Depends(get_current_user)):
    check_can_write(user)
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])
    if daybook.get("locked"):
        raise HTTPException(status_code=400, detail="Day book is locked")

    line = {
        "id": str(uuid.uuid4()),
        "day_book_id": daybook_id,
        **data.model_dump(),
        "attachment_url": "",
        "status": "DRAFT",
        "verified_by": None,
        "verified_at": None,
        "created_by": user["id"],
        "updated_by": None,
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    await db.outflow_vouchers.insert_one(line)
    line.pop("_id", None)
    await create_audit_log("outflow", line["id"], "CREATE", None, line, user)
    await recalculate_daybook(daybook_id)
    return line


@daybook_router.put("/outflows/{line_id}")
async def update_outflow(line_id: str, data: OutflowCreate, user=Depends(get_current_user)):
    check_can_write(user)
    line = await db.outflow_vouchers.find_one({"id": line_id}, {"_id": 0})
    if not line:
        raise HTTPException(status_code=404, detail="Outflow voucher not found")
    if line.get("status") == "VERIFIED" and user["role"] != "ADMIN":
        raise HTTPException(status_code=400, detail="Verified records cannot be edited")
    daybook = await db.day_books.find_one({"id": line["day_book_id"]}, {"_id": 0})
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])

    update = data.model_dump()
    update["updated_by"] = user["id"]
    await db.outflow_vouchers.update_one({"id": line_id}, {"$set": update})
    await create_audit_log("outflow", line_id, "UPDATE", line, {**line, **update}, user)
    await recalculate_daybook(line["day_book_id"])
    updated = await db.outflow_vouchers.find_one({"id": line_id}, {"_id": 0})
    return updated


@daybook_router.delete("/outflows/{line_id}")
async def delete_outflow(line_id: str, user=Depends(get_current_user)):
    check_can_write(user)
    line = await db.outflow_vouchers.find_one({"id": line_id}, {"_id": 0})
    if not line:
        raise HTTPException(status_code=404, detail="Outflow voucher not found")
    if line.get("status") == "VERIFIED" and user["role"] != "ADMIN":
        raise HTTPException(status_code=400, detail="Verified records cannot be deleted")
    daybook = await db.day_books.find_one({"id": line["day_book_id"]}, {"_id": 0})
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])

    await db.outflow_vouchers.delete_one({"id": line_id})
    await create_audit_log("outflow", line_id, "DELETE", line, None, user)
    await recalculate_daybook(line["day_book_id"])
    return {"message": "Deleted"}


@daybook_router.post("/outflows/{line_id}/verify")
async def verify_outflow(line_id: str, user=Depends(get_current_user)):
    check_can_write(user)
    line = await db.outflow_vouchers.find_one({"id": line_id}, {"_id": 0})
    if not line:
        raise HTTPException(status_code=404, detail="Outflow voucher not found")
    if line.get("status") == "VERIFIED":
        raise HTTPException(status_code=400, detail="Already verified")

    now = datetime.now(timezone.utc).isoformat()
    await db.outflow_vouchers.update_one({"id": line_id}, {"$set": {
        "status": "VERIFIED", "verified_by": user["id"], "verified_at": now
    }})
    await create_audit_log("outflow", line_id, "VERIFY", line, {**line, "status": "VERIFIED"}, user)
    updated = await db.outflow_vouchers.find_one({"id": line_id}, {"_id": 0})
    return updated


# ============ DENOMINATION ROUTES ============
class DenominationCreate(BaseModel):
    d1: int = 0
    d2: int = 0
    d5: int = 0
    d10: int = 0
    d20: int = 0
    d50: int = 0
    d100: int = 0
    d200: int = 0
    d500: int = 0
    d2000: int = 0


@daybook_router.get("/daybooks/{daybook_id}/denominations")
async def get_denominations(daybook_id: str, user=Depends(get_current_user)):
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])
    denom = await db.denominations.find_one({"day_book_id": daybook_id}, {"_id": 0})
    return denom


@daybook_router.post("/daybooks/{daybook_id}/denominations")
async def save_denominations(daybook_id: str, data: DenominationCreate, user=Depends(get_current_user)):
    check_can_write(user)
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])

    d = data.model_dump()
    total = (d["d1"] * 1 + d["d2"] * 2 + d["d5"] * 5 + d["d10"] * 10 +
             d["d20"] * 20 + d["d50"] * 50 + d["d100"] * 100 + d["d200"] * 200 +
             d["d500"] * 500 + d["d2000"] * 2000)

    existing = await db.denominations.find_one({"day_book_id": daybook_id}, {"_id": 0})
    if existing:
        before = existing.copy()
        await db.denominations.update_one({"day_book_id": daybook_id}, {"$set": {
            **d, "total_amount": total, "updated_by": user["id"]
        }})
        after = {**existing, **d, "total_amount": total}
        await create_audit_log("denomination", existing["id"], "UPDATE", before, after, user)
    else:
        doc = {
            "id": str(uuid.uuid4()),
            "day_book_id": daybook_id,
            **d,
            "total_amount": total,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "updated_by": user["id"]
        }
        await db.denominations.insert_one(doc)
        doc.pop("_id", None)
        await create_audit_log("denomination", doc["id"], "CREATE", None, doc, user)

    # Update user_closing to match denomination total
    await db.day_books.update_one({"id": daybook_id}, {"$set": {"user_closing": total}})
    await recalculate_daybook(daybook_id)

    result = await db.denominations.find_one({"day_book_id": daybook_id}, {"_id": 0})
    return result


# ============ BATCH VERIFY ============
@daybook_router.post("/daybooks/{daybook_id}/collections/emi/verify-all")
async def verify_all_emi(daybook_id: str, user=Depends(get_current_user)):
    check_can_write(user)
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])

    now = datetime.now(timezone.utc).isoformat()
    result = await db.collection_emi_lines.update_many(
        {"day_book_id": daybook_id, "status": "DRAFT"},
        {"$set": {"status": "VERIFIED", "verified_by": user["id"], "verified_at": now}}
    )
    await create_audit_log("collection_emi", daybook_id, "VERIFY_ALL", None, {"count": result.modified_count}, user)
    return {"message": f"Verified {result.modified_count} EMI lines"}


@daybook_router.post("/daybooks/{daybook_id}/collections/other/verify-all")
async def verify_all_other(daybook_id: str, user=Depends(get_current_user)):
    check_can_write(user)
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER":
        check_branch_access(user, daybook["office_id"])

    now = datetime.now(timezone.utc).isoformat()
    result = await db.collection_other_lines.update_many(
        {"day_book_id": daybook_id, "status": "DRAFT"},
        {"$set": {"status": "VERIFIED", "verified_by": user["id"], "verified_at": now}}
    )
    await create_audit_log("collection_other", daybook_id, "VERIFY_ALL", None, {"count": result.modified_count}, user)
    return {"message": f"Verified {result.modified_count} Other lines"}
