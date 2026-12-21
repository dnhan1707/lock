# Test accounts (local development)

Made by `docker compose exec api python -m seeds.demo` (run it in `project-lock-backend`). The script is `project-lock-backend/seeds/demo.py`.

**Password for every account: `lockdemo123`**

| # | Name | Phone | Case |
| --- | --- | --- | --- |
| 1 | Alice Nguyen | (415) 555-0101 | Locked with Bob for 47 days. Both have photos and a status set; Our list has 4 open plans and 2 done; wishlists on both sides, each has secretly claimed one of the other's wishes ("I'll get this"). One of Alice's wishes has a photo and one is "Got it". |
| 2 | Bob Tran | (415) 555-0102 | The other side of Alice's lock. |
| 3 | Chloe Pham | (415) 555-0103 | Single. Ended her lock with Dan on her own, 3 days ago (it lasted 117 days). Has 1 wish. |
| 4 | Dan Le | (415) 555-0104 | Single. Sees "Chloe ended your lock" the first time he opens the app. History: Chloe (she ended it), Jade (ended together). |
| 5 | Emma Vo | (415) 555-0105 | Single, never locked, joined 6 days ago. Use her to accept Ivan's invite. |
| 6 | Finn Hoang | (415) 555-0106 | Locked with Gia for 12 days. Asked 2 hours ago to end it together; waiting for Gia. |
| 7 | Gia Do | (415) 555-0107 | Locked with Finn. Sees Finn's end-together request. Photo sharing is off: Finn sees her initial with a ❤️. |
| 8 | Hana Bui | (415) 555-0108 | Deleting her account, 20 days left. Looking her up shows "Leaving Lock". |
| 9 | Ivan Dang | (415) 555-0109 | Single, waiting on an open invite. Open the link while logged in as Emma to lock them. |
| 10 | Jade Ly | (415) 555-0110 | Single. Ended a lock with Dan together, 150 days ago. |

## Good to know

- **Every run starts over.** It removes these 10 accounts (with the real account-removal code) and builds them again, so anything you changed while testing is undone.
- **Links change on each run.** The script prints Ivan's invite link and Finn's "end together" link (Gia opens it); old ones stop working.
- **Run it again** when statuses have faded (12 hours) or links have expired (24 hours).
- The phone numbers are fictional (555-01xx). Signing up a new account still needs the fixed code from the backend `.env`.
- Development only: the script refuses to run when `APP_ENV=production`.
