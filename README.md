# Exam Duty

Plans exam duties for a college, tells faculty about them on their phone, and runs the exam day. Made for RNGPIT first, for both mid-semester and GTU exams.

| Web panel | Android app |
| --- | --- |
| ![Duty board](docs/duty-board.jpg) | <img src="docs/app-home.jpg" width="230" alt="Faculty home in the app"> |

The people in the pictures are invented.

## What it does

- **Knows who is free.** For every session it checks classes, approved leave, other duties, rest time, relatives in the exam and more, and says why someone cannot come.
- **Duty board.** Drag a person onto a place. Colours show at once whether it fits. Auto-fill completes an exam fairly and leaves pinned people alone.
- **Exam day.** Check-in with a code, late and absent marks, and the best replacement in one click.
- **Faculty side.** Confirm, say you cannot come, swap, ask for leave, wishes, notifications.
- **Change it without code.** Rules and their strength, exceptions per person, department or date, your own rules, colours, menu, pages, words, extra fields, duty types, roles, notification texts and letters are all in the admin panel.
- **History.** Every change is recorded with who made it and what it was before. Settings and lists can be put back.

## Set it up

### 1. Put the web app on Vercel
1. Open [vercel.com/new](https://vercel.com/new) and import this repository.
2. Press Deploy. The right commands are already in the repository, whether Vercel picks the main folder or `web` as Root Directory.

The free Vercel plan is meant for personal, non-commercial use. Check that this suits the college.

### 2. Create the first login
Open the web address. The page asks for the one-time setup code, which is only in the database (table `app_secrets`, key `setup_code`). It stops working after the first login is created.

Then, in this order: **Rooms and lists**, **Faculty**, **Timetable** (each has *Import from Excel*), **Rules**, **Logins**, **Exams**. To look around first, load the sample college from the Dashboard and remove it later with one click.

### 3. Switch on phone notifications
In the web panel open **Customise, Phone notifications** and follow the four steps. You need a free Firebase project with an Android app named exactly `com.examduty.app`.

### 4. Give faculty the app
Download the APK from [Releases](../../releases), and share it. The phone asks to allow installing from this source.

## How it is built

| Folder | What is in it |
| --- | --- |
| `core/` | Every rule, the availability check, Auto-fill and all actions. Plain TypeScript, no server needed. |
| `web/` | Web panel, React and Vite |
| `app/` | Android app, Flutter |
| `supabase/` | Database, access rules and the server function |

The browser never decides anything important. It sends an action, and the server runs the same `core` code again before saving. Row-level security in the database limits what each login can read.

### Work on it

```
cd web && npm install && npm run dev
node --test core/*.test.ts
cd supabase/tests && npm install && node --test
cd app && flutter test
```

The keys in the code are Supabase's public keys. Anything private stays in the database or on the owner's computer.

**Android.** GitHub builds the app on every change. The owner then signs it with `bash app/tool/sign.sh`. Keep the `signing` folder safe: without it, phones refuse to update the installed app.

**Another Supabase project.** Run the files in `supabase/migrations`, change the address in `0002_clock.sql`, deploy `supabase/functions/api` with JWT checking off (it checks logins itself), and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` on Vercel, plus `SUPABASE_URL` and `SUPABASE_KEY` as `--dart-define` for the app.

## Not included yet

Email and WhatsApp messages, file attachments for leave, student seating plans, and an iPhone app.
