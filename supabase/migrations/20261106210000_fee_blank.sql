-- Blank money stays blank in the fee lines.
-- A collected value of 0 is removed only when the debt header has no collected amount,
-- or when the row is an overdue list with no receivable.
-- Remaining on a fee line is removed when the debt header has no remaining amount.
-- Rows that already have a collected or remaining figure on the header are left as they are.

update hub_debt_fees as fee
set collected = null
from hub_debts as debt
where fee.debt_id = debt.id
  and fee.collected = 0
  and (debt.collected is null or debt.receivable is null);

update hub_debts
set collected = null
where collected = 0
  and receivable is null;

update hub_debt_fees as fee
set remaining = null
from hub_debts as debt
where fee.debt_id = debt.id
  and debt.remaining is null;
