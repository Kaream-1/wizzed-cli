# Commands

| Command | Shows |
|---|---|
| `invoice <order>` | The bill of an order, with its pieces, the total and the time to pay |
| `receipt <order>` | One line for the cash book |
| `reminder <order>` | The letter to a customer who has not paid |
| `statement <customer>` | All orders of a customer and their sum |
| `revenue` | The sum of all orders for each country |
| `best` | The order with the highest total |
| `freight <order>` | What sending costs |
| `label <order>` | The text on the parcel |
| `customs <order>` | The paper for a parcel that leaves the European Union |
| `pallet` | Which open orders need a pallet |
| `van` | How heavy the open orders are together |
| `calendar` | Until when each open order is to be paid |
| `terms <customer>` | How long a customer has time to pay |
| `low` | Articles that are nearly used up |
| `cancel <order>` | Takes back an order |
| `cleanup <date>` | Takes back all open orders that are older than this date |
| `batch "<step>; <step>"` | Several steps, such as `cancel 1; send 2`, one after the other |
| `export` | All orders for the tax office |
