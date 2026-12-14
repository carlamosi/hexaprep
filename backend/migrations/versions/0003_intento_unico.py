"""intento: una sola respuesta por posición de la sesión (frena el doble envío)

Revision ID: 0003
Revises: 0002
"""
from alembic import op
import sqlalchemy as sa


revision = '0003'
down_revision = '0002'
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    # duplicados antiguos (si los hay): se renumeran al final de su sesión, no se borra nada
    dups = conn.execute(sa.text(
        "SELECT id, sesion_id FROM intento i WHERE EXISTS (SELECT 1 FROM intento j WHERE j.sesion_id = i.sesion_id "
        "AND j.posicion_sesion = i.posicion_sesion AND j.id < i.id) ORDER BY id")).all()
    for iid, sid in dups:
        n = conn.execute(sa.text("SELECT max(posicion_sesion) FROM intento WHERE sesion_id = :s"), {"s": sid}).scalar()
        conn.execute(sa.text("UPDATE intento SET posicion_sesion = :n WHERE id = :i"), {"n": n + 1, "i": iid})
    with op.batch_alter_table('intento') as b:
        b.create_unique_constraint('uq_intento_sesion_posicion', ['sesion_id', 'posicion_sesion'])


def downgrade() -> None:
    with op.batch_alter_table('intento') as b:
        b.drop_constraint('uq_intento_sesion_posicion', type_='unique')
