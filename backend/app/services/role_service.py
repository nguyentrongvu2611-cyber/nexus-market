from __future__ import annotations

from typing import Optional
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.base import utcnow
from app.models.identity import Role, UserRole


def get_role_by_code(db: Session, code: str) -> Optional[Role]:
    return db.scalar(select(Role).where(Role.code == code))


def grant_role(
    db: Session, user_id: int, role_code: str, granted_by: Optional[int] = None
) -> UserRole:
    role = get_role_by_code(db, role_code)
    if role is None:
        raise ValueError(f"Role '{role_code}' chưa được seed")

    ur = db.get(UserRole, (user_id, role.id))
    if ur is not None:
        if ur.revoked_at is not None:
            ur.revoked_at = None
            ur.granted_at = utcnow()
            ur.granted_by = granted_by
    else:
        ur = UserRole(
            user_id=user_id,
            role_id=role.id,
            granted_at=utcnow(),
            granted_by=granted_by,
        )
        db.add(ur)
    db.flush()
    return ur


def revoke_role(db: Session, user_id: int, role_code: str) -> bool:
    role = get_role_by_code(db, role_code)
    if role is None:
        return False
    ur = db.get(UserRole, (user_id, role.id))
    if ur is None or ur.revoked_at is not None:
        return False
    ur.revoked_at = utcnow()
    db.flush()
    return True