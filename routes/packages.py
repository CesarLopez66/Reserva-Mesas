from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from config.database import get_db
from models.package import Package
from schemas import PackageOut

router = APIRouter()


@router.get("/", response_model=list[PackageOut])
async def list_packages(db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(select(Package).where(Package.is_active.is_(True)))
    ).scalars().all()
    return [PackageOut.model_validate(p) for p in rows]
