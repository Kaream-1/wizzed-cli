import { batch } from './batch.ts';
import { best } from './best.ts';
import { calendar } from './calendar.ts';
import { cancel } from './cancel.ts';
import { cleanup } from './cleanup.ts';
import { customs } from './customs.ts';
import { freight } from './freight.ts';
import { invoice } from './invoice.ts';
import { label } from './label.ts';
import { low } from './low.ts';
import { pallet } from './pallet.ts';
import { receipt } from './receipt.ts';
import { reminder } from './reminder.ts';
import { revenue } from './revenue.ts';
import { statement } from './statement.ts';
import { terms } from './terms.ts';
import { van } from './van.ts';
import type { Command } from '../types.ts';
import old from '../old/export.cjs';

export const commands: Record<string, Command> = {
  batch, best, calendar, cancel, cleanup, customs, freight, invoice, label, low, pallet, receipt, reminder, revenue, statement, terms, van,
  export: office => old.lines(office).join('\n'),
};
