# Kaizen — product spec

One personal app for everything (single user). Formerly FitOS. Runs on iPhone via SideStore (free Apple ID,
unsigned .ipa built on free GitHub Actions macOS runners) and ships features as Expo Updates (OTA).
Local-first SQLite; optional sync to the user's own Supabase project.

## Modules

### Fitness (exists)
Food + micronutrients, gym (routines, PPL planner, reviews, PRs, goals, muscle map), runs (GPS), body, weight goal.

### Attendance (college, 10-point CGPA university)
- Rule: **75% minimum per subject** (overall % shown for information only). Threshold configurable per subject.
- Class types: lectures, labs/practicals, extra/makeup classes. **Labs are separate subjects** with their own %.
- Weekly **timetable**; each day tap Present / Absent / Cancelled per class. Extra classes can be added ad hoc.
- **"Can I bunk?"**: per subject, classes you can still skip and stay ≥ 75%, or classes needed to get back above.
- Semester start/end dates and holidays so predictions count only remaining real class days.
- Timetable entered from the user's screenshot, plus an in-app weekly grid editor.
- Reminder after college to mark the day; warning when a subject nears/drops below its minimum.
- Widgets: overall % + lowest subject; today's classes.

### Money
- Accounts: bank account(s). Income: mixed (salary/stipend + other).
- Logging: 2-tap quick add (also from a widget), bank-SMS → iPhone Shortcuts automation → `kaizen://` deep link,
  bank statement import (CSV/PDF), receipt scan (on-device text recognition).
- Budgets per category; subscriptions & bills with due-date reminders; lend/borrow with friends (settle up);
  savings goals and investments (SIP/stocks/FD) with net worth.
- Face ID lock for the module.

### Habits
Types: yes/no daily, counted (target per day), quit/avoid (clean-day streaks, log slips), X times per week.

### Tasks
Priorities **P1–P4** (sorted by priority then due). Due dates + reminders, Today/Upcoming/Overdue,
projects/lists, recurring tasks, subtasks + notes.

### Today (home)
One scroll: today's classes, top tasks, habits to tick, calories/macros left, money spent today/this month.

## Platform decisions
- Native modules baked into the one-time build (so later work is OTA): updates, local-authentication,
  secure-store, camera, text recognition, document-picker, print, calendar, clipboard, web-browser, crypto,
  sensors, background-task, blur, linear-gradient, image, widgets (WidgetKit via @bacons/apple-targets + App Group).
- Removed from scope on purpose: study tracker, marks/CGPA tracker.
