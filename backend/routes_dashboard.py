from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query
from fastapi.responses import StreamingResponse
from typing import Optional, List
import uuid
import io
import json
from datetime import datetime, timezone

from db import db
from auth import get_current_user, require_roles
from audit import create_audit_log

dashboard_router = APIRouter()


# ============ DASHBOARD ROUTES ============
@dashboard_router.get("/dashboard/summary")
async def dashboard_summary(office_id: Optional[str] = None, date_from: Optional[str] = None, date_to: Optional[str] = None, user=Depends(get_current_user)):
    query = {}
    if user["role"] == "BRANCH_USER":
        query["office_id"] = user["office_id"]
    elif office_id:
        query["office_id"] = office_id
    if date_from:
        query.setdefault("date", {})["$gte"] = date_from
    if date_to:
        query.setdefault("date", {})["$lte"] = date_to

    daybooks = await db.day_books.find(query, {"_id": 0}).to_list(10000)
    total_opening = sum(d.get("opening_balance", 0) or 0 for d in daybooks)
    total_collections = sum(d.get("system_collections", 0) or 0 for d in daybooks)
    total_deposits = sum(d.get("system_deposits", 0) or 0 for d in daybooks)
    total_outflows = sum(d.get("system_outflows", 0) or 0 for d in daybooks)
    total_closing = sum(d.get("system_closing", 0) or 0 for d in daybooks)
    amber_count = sum(1 for d in daybooks if d.get("status") == "AMBER")
    red_count = sum(1 for d in daybooks if d.get("status") == "RED")
    green_count = sum(1 for d in daybooks if d.get("status") == "GREEN")

    return {
        "total_opening": round(total_opening, 2),
        "total_collections": round(total_collections, 2),
        "total_deposits": round(total_deposits, 2),
        "total_outflows": round(total_outflows, 2),
        "total_closing": round(total_closing, 2),
        "amber_count": amber_count,
        "red_count": red_count,
        "green_count": green_count,
        "total_daybooks": len(daybooks)
    }


@dashboard_router.get("/dashboard/consolidated")
async def dashboard_consolidated(office_id: Optional[str] = None, date_from: Optional[str] = None, date_to: Optional[str] = None, status: Optional[str] = None, user=Depends(get_current_user)):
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

    daybooks = await db.day_books.find(query, {"_id": 0}).sort("date", -1).to_list(10000)
    offices = {o["id"]: o for o in await db.offices.find({}, {"_id": 0}).to_list(1000)}
    for d in daybooks:
        office = offices.get(d.get("office_id", ""), {})
        d["office_name"] = office.get("name", "")
        d["office_code"] = office.get("code", "")
    return daybooks


# ============ IMPORT ROUTES ============
@dashboard_router.post("/import/upload")
async def import_upload(file: UploadFile = File(...), voucher_type: str = Query("emi"), office_id: str = Query(...), date: str = Query(...), user=Depends(get_current_user)):
    if user["role"] in ["AUDITOR", "HO"]:
        raise HTTPException(status_code=403, detail="View-only access")
    if user["role"] == "BRANCH_USER" and user.get("office_id") != office_id:
        raise HTTPException(status_code=403, detail="Access denied")

    import openpyxl
    content = await file.read()
    wb = openpyxl.load_workbook(io.BytesIO(content))
    ws = wb.active

    rows_data = []
    errors = []
    headers = [str(cell.value or "").strip().lower() for cell in ws[1]]

    for idx, row in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        if all(v is None for v in row):
            continue
        row_dict = {}
        row_errors = []

        if voucher_type == "emi":
            try:
                row_dict = {
                    "sr_no": int(row[0] or 0) if len(row) > 0 and row[0] else idx - 1,
                    "date": str(row[1] or date) if len(row) > 1 else date,
                    "day": str(row[2] or "") if len(row) > 2 else "",
                    "ro_name": str(row[3] or "") if len(row) > 3 else "",
                    "center_no": str(row[4] or "") if len(row) > 4 else "",
                    "center_name": str(row[5] or "") if len(row) > 5 else "",
                    "loan_id": str(row[6] or "") if len(row) > 6 else "",
                    "client_name": str(row[7] or "") if len(row) > 7 else "",
                    "receipt_no": str(row[8] or "") if len(row) > 8 else "",
                    "expected_amount": float(row[9] or 0) if len(row) > 9 else 0,
                    "actual_amount": float(row[10] or 0) if len(row) > 10 else 0,
                }
                if not row_dict["client_name"]:
                    row_errors.append("Missing client name")
                if not row_dict["receipt_no"]:
                    row_errors.append("Missing receipt no")
            except (ValueError, TypeError) as e:
                row_errors.append(f"Data conversion error: {str(e)}")
        else:
            try:
                row_dict = {
                    "sr_no": int(row[0] or 0) if len(row) > 0 and row[0] else idx - 1,
                    "date": str(row[1] or date) if len(row) > 1 else date,
                    "day": str(row[2] or "") if len(row) > 2 else "",
                    "form": str(row[3] or "") if len(row) > 3 else "",
                    "receipt_no": str(row[4] or "") if len(row) > 4 else "",
                    "amount": float(row[5] or 0) if len(row) > 5 else 0,
                }
                if not row_dict["receipt_no"]:
                    row_errors.append("Missing receipt no")
                if row_dict["amount"] <= 0:
                    row_errors.append("Amount must be positive")
            except (ValueError, TypeError) as e:
                row_errors.append(f"Data conversion error: {str(e)}")

        rows_data.append({
            "row_num": idx,
            "data": row_dict,
            "errors": row_errors,
            "valid": len(row_errors) == 0
        })

    # Check for duplicate receipt numbers
    receipt_nos = [r["data"].get("receipt_no", "") for r in rows_data if r["valid"] and r["data"].get("receipt_no")]
    seen = set()
    for i, rn in enumerate(receipt_nos):
        if rn in seen:
            for r in rows_data:
                if r["data"].get("receipt_no") == rn and r["valid"]:
                    r["errors"].append(f"Duplicate receipt no: {rn}")
                    r["valid"] = False
                    break
        seen.add(rn)

    batch_id = str(uuid.uuid4())
    batch = {
        "id": batch_id,
        "office_id": office_id,
        "date": date,
        "voucher_type": voucher_type,
        "file_name": file.filename,
        "uploaded_by": user["id"],
        "uploaded_at": datetime.now(timezone.utc).isoformat(),
        "total_rows": len(rows_data),
        "success_rows": sum(1 for r in rows_data if r["valid"]),
        "failed_rows": sum(1 for r in rows_data if not r["valid"]),
        "status": "PREVIEW",
        "rows": rows_data
    }
    await db.import_batches.insert_one(batch)
    batch.pop("_id", None)
    return batch


@dashboard_router.post("/import/confirm/{batch_id}")
async def import_confirm(batch_id: str, user=Depends(get_current_user)):
    if user["role"] in ["AUDITOR", "HO"]:
        raise HTTPException(status_code=403, detail="View-only access")

    batch = await db.import_batches.find_one({"id": batch_id}, {"_id": 0})
    if not batch:
        raise HTTPException(status_code=404, detail="Import batch not found")
    if batch.get("status") != "PREVIEW":
        raise HTTPException(status_code=400, detail="Batch already processed")

    office_id = batch["office_id"]
    date = batch["date"]
    voucher_type = batch["voucher_type"]

    # Ensure daybook exists
    daybook = await db.day_books.find_one({"office_id": office_id, "date": date}, {"_id": 0})
    if not daybook:
        prev = await db.day_books.find_one(
            {"office_id": office_id, "date": {"$lt": date}},
            {"_id": 0}, sort=[("date", -1)]
        )
        opening = prev.get("system_closing", 0) if prev else 0
        daybook = {
            "id": str(uuid.uuid4()),
            "office_id": office_id,
            "date": date,
            "opening_balance": opening,
            "system_collections": 0, "system_deposits": 0, "system_outflows": 0,
            "system_closing": opening, "user_closing": 0, "diff_amount": 0,
            "status": "RED", "created_by": user["id"], "locked": False,
            "created_at": datetime.now(timezone.utc).isoformat()
        }
        await db.day_books.insert_one(daybook)
        daybook.pop("_id", None)

    valid_rows = [r for r in batch.get("rows", []) if r.get("valid")]
    inserted = 0
    for r in valid_rows:
        d = r["data"]
        if voucher_type == "emi":
            line = {
                "id": str(uuid.uuid4()),
                "day_book_id": daybook["id"],
                **d,
                "status": "DRAFT",
                "verified_by": None, "verified_at": None,
                "created_by": user["id"], "updated_by": None,
                "created_at": datetime.now(timezone.utc).isoformat()
            }
            await db.collection_emi_lines.insert_one(line)
        else:
            line = {
                "id": str(uuid.uuid4()),
                "day_book_id": daybook["id"],
                **d,
                "status": "DRAFT",
                "verified_by": None, "verified_at": None,
                "created_by": user["id"], "updated_by": None,
                "created_at": datetime.now(timezone.utc).isoformat()
            }
            await db.collection_other_lines.insert_one(line)
        inserted += 1

    await db.import_batches.update_one({"id": batch_id}, {"$set": {"status": "COMPLETED"}})
    await create_audit_log("import", batch_id, "IMPORT_CONFIRM", None, {"inserted": inserted, "voucher_type": voucher_type}, user)

    # Recalculate
    from routes_daybook import recalculate_daybook
    await recalculate_daybook(daybook["id"])

    return {"message": f"Imported {inserted} rows", "daybook_id": daybook["id"]}


@dashboard_router.get("/import/batches")
async def list_import_batches(user=Depends(get_current_user)):
    query = {}
    if user["role"] == "BRANCH_USER":
        query["office_id"] = user["office_id"]
    batches = await db.import_batches.find(query, {"_id": 0, "rows": 0}).sort("uploaded_at", -1).to_list(100)
    return batches


# ============ REPORT ROUTES ============
@dashboard_router.get("/reports/daybook/{daybook_id}/excel")
async def export_daybook_excel(daybook_id: str, user=Depends(get_current_user)):
    import openpyxl
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER" and user.get("office_id") != daybook["office_id"]:
        raise HTTPException(status_code=403, detail="Access denied")

    office = await db.offices.find_one({"id": daybook["office_id"]}, {"_id": 0})
    wb = openpyxl.Workbook()

    # Summary sheet
    ws = wb.active
    ws.title = "Summary"
    ws.append(["Branch Day Book Report"])
    ws.append(["Office", office.get("name", "") if office else ""])
    ws.append(["Date", daybook["date"]])
    ws.append([])
    ws.append(["Opening Balance", daybook.get("opening_balance", 0)])
    ws.append(["Total Collections", daybook.get("system_collections", 0)])
    ws.append(["Total Deposits", daybook.get("system_deposits", 0)])
    ws.append(["Total Payments/Withdrawals", daybook.get("system_outflows", 0)])
    ws.append(["System Closing Balance", daybook.get("system_closing", 0)])
    ws.append(["User Closing Balance", daybook.get("user_closing", 0)])
    ws.append(["Difference", daybook.get("diff_amount", 0)])
    ws.append(["Status", daybook.get("status", "")])

    # EMI Collections sheet
    ws_emi = wb.create_sheet("EMI Collections")
    ws_emi.append(["Sr.No", "Date", "Day", "R.O. Name", "Center No", "Center Name", "Loan ID", "Client Name", "Receipt No", "Expected", "Actual", "Status"])
    emi_lines = await db.collection_emi_lines.find({"day_book_id": daybook_id}, {"_id": 0}).to_list(10000)
    for l in emi_lines:
        ws_emi.append([l.get("sr_no"), l.get("date"), l.get("day"), l.get("ro_name"), l.get("center_no"), l.get("center_name"), l.get("loan_id"), l.get("client_name"), l.get("receipt_no"), l.get("expected_amount"), l.get("actual_amount"), l.get("status")])

    # Other Collections sheet
    ws_other = wb.create_sheet("Other Collections")
    ws_other.append(["Sr.No", "Date", "Day", "Form", "Receipt No", "Amount", "Status"])
    other_lines = await db.collection_other_lines.find({"day_book_id": daybook_id}, {"_id": 0}).to_list(10000)
    for l in other_lines:
        ws_other.append([l.get("sr_no"), l.get("date"), l.get("day"), l.get("form"), l.get("receipt_no"), l.get("amount"), l.get("status")])

    # Deposits sheet
    ws_dep = wb.create_sheet("Deposits")
    ws_dep.append(["Deposit To", "Deposit With", "Amount", "Reference No", "Remarks"])
    dep_lines = await db.deposit_lines.find({"day_book_id": daybook_id}, {"_id": 0}).to_list(10000)
    for l in dep_lines:
        ws_dep.append([l.get("deposit_to"), l.get("deposit_with"), l.get("amount"), l.get("reference_no"), l.get("remarks")])

    # Outflows sheet
    ws_out = wb.create_sheet("Payments-Withdrawals")
    ws_out.append(["Type", "Voucher No", "Payee", "Purpose", "Amount", "Mode", "Remarks", "Status"])
    out_lines = await db.outflow_vouchers.find({"day_book_id": daybook_id}, {"_id": 0}).to_list(10000)
    for l in out_lines:
        ws_out.append([l.get("type"), l.get("voucher_no"), l.get("payee"), l.get("purpose_head"), l.get("amount"), l.get("mode"), l.get("remarks"), l.get("status")])

    # Denomination sheet
    ws_den = wb.create_sheet("Denominations")
    denom = await db.denominations.find_one({"day_book_id": daybook_id}, {"_id": 0})
    if denom:
        ws_den.append(["Note", "Count", "Total"])
        for note in [2000, 500, 200, 100, 50, 20, 10, 5, 2, 1]:
            count = denom.get(f"d{note}", 0)
            ws_den.append([note, count, note * count])
        ws_den.append(["", "Grand Total", denom.get("total_amount", 0)])

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    filename = f"daybook_{daybook['date']}_{office.get('code', '')}.xlsx" if office else f"daybook_{daybook['date']}.xlsx"
    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f"attachment; filename={filename}"})


@dashboard_router.get("/reports/daybook/{daybook_id}/pdf")
async def export_daybook_pdf(daybook_id: str, user=Depends(get_current_user)):
    from reportlab.lib.pagesizes import A4
    from reportlab.lib import colors
    from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
    from reportlab.lib.styles import getSampleStyleSheet

    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER" and user.get("office_id") != daybook["office_id"]:
        raise HTTPException(status_code=403, detail="Access denied")

    office = await db.offices.find_one({"id": daybook["office_id"]}, {"_id": 0})
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4)
    styles = getSampleStyleSheet()
    elements = []

    elements.append(Paragraph("Digamber Finance - Branch Day Book", styles['Title']))
    elements.append(Paragraph(f"Office: {office.get('name', '') if office else ''}", styles['Normal']))
    elements.append(Paragraph(f"Date: {daybook['date']}", styles['Normal']))
    elements.append(Spacer(1, 20))

    summary_data = [
        ["Item", "Amount (Rs.)"],
        ["Opening Balance", f"{daybook.get('opening_balance', 0):,.2f}"],
        ["Total Collections", f"{daybook.get('system_collections', 0):,.2f}"],
        ["Total Deposits", f"{daybook.get('system_deposits', 0):,.2f}"],
        ["Total Payments/Withdrawals", f"{daybook.get('system_outflows', 0):,.2f}"],
        ["System Closing Balance", f"{daybook.get('system_closing', 0):,.2f}"],
        ["User Closing Balance", f"{daybook.get('user_closing', 0):,.2f}"],
        ["Difference", f"{daybook.get('diff_amount', 0):,.2f}"],
        ["Status", daybook.get('status', '')]
    ]
    t = Table(summary_data, colWidths=[250, 150])
    t.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), colors.Color(0.91, 0.12, 0.39)),
        ('TEXTCOLOR', (0, 0), (-1, 0), colors.white),
        ('ALIGN', (1, 0), (1, -1), 'RIGHT'),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
        ('FONTSIZE', (0, 0), (-1, -1), 9),
    ]))
    elements.append(t)
    elements.append(Spacer(1, 20))

    # EMI Collections
    emi_lines = await db.collection_emi_lines.find({"day_book_id": daybook_id}, {"_id": 0}).to_list(10000)
    if emi_lines:
        elements.append(Paragraph("EMI Collections", styles['Heading2']))
        emi_data = [["Sr", "Client", "Loan ID", "Receipt", "Expected", "Actual", "Status"]]
        for l in emi_lines:
            emi_data.append([l.get("sr_no", ""), l.get("client_name", "")[:20], l.get("loan_id", ""), l.get("receipt_no", ""), f"{l.get('expected_amount', 0):,.0f}", f"{l.get('actual_amount', 0):,.0f}", l.get("status", "")])
        et = Table(emi_data, colWidths=[30, 100, 60, 60, 70, 70, 60])
        et.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.Color(0.94, 0.95, 0.97)),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
            ('FONTSIZE', (0, 0), (-1, -1), 8),
        ]))
        elements.append(et)
        elements.append(Spacer(1, 15))

    doc.build(elements)
    buf.seek(0)
    filename = f"daybook_{daybook['date']}_{office.get('code', '') if office else ''}.pdf"
    return StreamingResponse(buf, media_type="application/pdf",
                             headers={"Content-Disposition": f"attachment; filename={filename}"})


@dashboard_router.get("/reports/consolidated/excel")
async def export_consolidated_excel(date_from: Optional[str] = None, date_to: Optional[str] = None, office_id: Optional[str] = None, user=Depends(get_current_user)):
    import openpyxl
    query = {}
    if user["role"] == "BRANCH_USER":
        query["office_id"] = user["office_id"]
    elif office_id:
        query["office_id"] = office_id
    if date_from:
        query.setdefault("date", {})["$gte"] = date_from
    if date_to:
        query.setdefault("date", {})["$lte"] = date_to

    daybooks = await db.day_books.find(query, {"_id": 0}).sort("date", -1).to_list(10000)
    offices = {o["id"]: o for o in await db.offices.find({}, {"_id": 0}).to_list(1000)}

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Consolidated Report"
    ws.append(["Branch", "Date", "Opening", "Collections", "Deposits", "Payments", "System Closing", "User Closing", "Difference", "Status"])
    for d in daybooks:
        office = offices.get(d.get("office_id", ""), {})
        ws.append([
            office.get("name", ""),
            d.get("date", ""),
            d.get("opening_balance", 0),
            d.get("system_collections", 0),
            d.get("system_deposits", 0),
            d.get("system_outflows", 0),
            d.get("system_closing", 0),
            d.get("user_closing", 0),
            d.get("diff_amount", 0),
            d.get("status", "")
        ])

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(buf, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": "attachment; filename=consolidated_report.xlsx"})


# ============ AUDIT LOG ROUTES ============
@dashboard_router.get("/audit-logs")
async def list_audit_logs(
    entity_type: Optional[str] = None,
    entity_id: Optional[str] = None,
    actor_user_id: Optional[str] = None,
    office_id: Optional[str] = None,
    limit: int = 100,
    user=Depends(get_current_user)
):
    if user["role"] not in ["ADMIN", "AUDITOR", "HO"]:
        raise HTTPException(status_code=403, detail="Access denied")

    query = {}
    if entity_type:
        query["entity_type"] = entity_type
    if entity_id:
        query["entity_id"] = entity_id
    if actor_user_id:
        query["actor_user_id"] = actor_user_id
    if office_id:
        query["office_id"] = office_id

    logs = await db.audit_logs.find(query, {"_id": 0}).sort("timestamp", -1).to_list(limit)
    return logs


@dashboard_router.get("/audit-logs/daybook/{daybook_id}")
async def daybook_audit_logs(daybook_id: str, user=Depends(get_current_user)):
    daybook = await db.day_books.find_one({"id": daybook_id}, {"_id": 0})
    if not daybook:
        raise HTTPException(status_code=404, detail="Day book not found")
    if user["role"] == "BRANCH_USER" and user.get("office_id") != daybook["office_id"]:
        raise HTTPException(status_code=403, detail="Access denied")

    # Get all audit logs related to this daybook
    entity_ids = [daybook_id]
    emi_lines = await db.collection_emi_lines.find({"day_book_id": daybook_id}, {"_id": 0, "id": 1}).to_list(10000)
    entity_ids.extend([l["id"] for l in emi_lines])
    other_lines = await db.collection_other_lines.find({"day_book_id": daybook_id}, {"_id": 0, "id": 1}).to_list(10000)
    entity_ids.extend([l["id"] for l in other_lines])
    dep_lines = await db.deposit_lines.find({"day_book_id": daybook_id}, {"_id": 0, "id": 1}).to_list(10000)
    entity_ids.extend([l["id"] for l in dep_lines])
    out_lines = await db.outflow_vouchers.find({"day_book_id": daybook_id}, {"_id": 0, "id": 1}).to_list(10000)
    entity_ids.extend([l["id"] for l in out_lines])

    logs = await db.audit_logs.find({"entity_id": {"$in": entity_ids}}, {"_id": 0}).sort("timestamp", -1).to_list(500)
    return logs
