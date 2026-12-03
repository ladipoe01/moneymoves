/**
 * Fictional sample statement — clearly labelled "Sample data" everywhere it
 * appears. No real person, no real account, numbers invented for the demo.
 * The demo story is built by running this CSV through the same parser and
 * stats engine as a real upload, so the demo proves the pipeline works.
 */
export const SAMPLE_CSV = `Date,Description,Debit,Withdrawals,Credit,Balance
05/01/2026 09:12,Salary - Poe Designs,,,850000,850000
06/01/2026 11:03,Transfer to Adaeze Okafor,50000,,,"800,000"
07/01/2026 16:40,SHOPRITE LEKKI,42500,,,"757,500"
09/01/2026 08:22,BOLT TRIP,3800,,,"753,700"
12/01/2026 10:00,DSTV SUBSCRIPTION,21000,,,"732,700"
15/01/2026 14:31,Transfer from Chidi Eze,,,120000,"852,700"
18/01/2026 19:05,JUMIA ORDER,67500,,,"785,200"
22/01/2026 13:15,KFC ADMIRALTY,12500,,,"772,700"
25/01/2026 07:48,FUEL TOTALENERGIES,30000,,,"742,700"
28/01/2026 20:00,NETFLIX,6400,,,"736,300"
02/02/2026 09:05,Salary - Poe Designs,,,850000,"1,586,300"
03/02/2026 12:20,Transfer to Mama,100000,,,"1,486,300"
05/02/2026 17:33,SPAR VICTORIA ISLAND,58000,,,"1,428,300"
08/02/2026 18:10,UBER TRIP,5200,,,"1,423,100"
14/02/2026 21:30,CINEMA FILMHOUSE,18000,,,"1,405,100"
20/02/2026 09:44,MTN AIRTIME,10000,,,"1,395,100"
24/02/2026 12:05,CHICKEN REPUBLIC,9800,,,"1,385,300"
01/03/2026 09:08,Salary - Poe Designs,,,900000,"2,285,300"
03/03/2026 15:26,Transfer to Adaeze Okafor,75000,,,"2,210,300"
07/03/2026 18:41,JUMIA ORDER,142000,,,"2,068,300"
10/03/2026 02:15,BOLT TRIP,4500,,,"2,063,800"
15/03/2026 10:00,DSTV SUBSCRIPTION,21000,,,"2,042,800"
20/03/2026 16:22,SHOPRITE LEKKI,51200,,,"1,991,600"
25/03/2026 13:54,Transfer from Chidi Eze,,,80000,"2,071,600"
28/03/2026 01:40,SPORTYBET,15000,,,"2,056,600"
30/03/2026 08:31,IKEJA ELECTRIC,35000,,,"2,021,600"
`;

/** Expected values for the sample above, hand-checked (see tests/sample-check). */
export const SAMPLE_EXPECTED = {
  rows: 26,
  totalIn: 2_800_000,
  totalOut: 778_400,
  net: 2_021_600,
  monthsActive: 3,
  biggestSpend: 142_000,
  busiestMonth: "March",
};
