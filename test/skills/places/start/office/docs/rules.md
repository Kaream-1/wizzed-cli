# Rules
- **Total:** the prices of all pieces of an order, in cents.
- **Freight:** 6.90, for express 14.90. An order with a total of 100.00 or more is sent free of charge, but never express.
- **Weight:** weights are calculated in grams. A parcel over 5000 g needs a pallet. The van carries 40000 g.
- **Time to pay:** private customers 14 days, companies 30 days.
- **Terms:** `terms` of a customer is `invoice` or `advance`.
- **Taking back:** a cancelled order gets the state `cancelled`.
- **Low:** an article is low if fewer pieces are there than its `least`.
- **Export:** one line for each order: number, day, total and days to pay, with `;` between them. The tax office reads the total as a plain number such as `12.50`.
