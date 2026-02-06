from db import db
import uuid
from datetime import datetime, timezone


async def create_audit_log(entity_type, entity_id, action, before_data, after_data, user, ip=""):
    doc = {
        "id": str(uuid.uuid4()),
        "entity_type": entity_type,
        "entity_id": entity_id,
        "action": action,
        "before_json": before_data,
        "after_json": after_data,
        "actor_user_id": user.get("id", "") if user else "",
        "actor_name": user.get("name", "") if user else "",
        "office_id": user.get("office_id", "") if user else "",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "ip": ip
    }
    await db.audit_logs.insert_one(doc)
