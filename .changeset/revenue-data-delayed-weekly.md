---
"@anticapture/dashboard": patch
---

The revenue page shows "Data delayed" when its data is more than 9 days old instead of 36 hours, because the Dune queries behind it now refresh weekly, on Mondays.
