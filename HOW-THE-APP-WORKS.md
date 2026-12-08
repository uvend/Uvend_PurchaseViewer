# How Covara Manager works

Covara Manager is one app with two sides. Covara stands for communication, operations, vending, accounting, reporting, and analytics. The field side is for people on the road. The office side is for planning, purchases, and people. Everyone signs in with a username and password. What they see depends on their role.

## Roles

**Admin** sees the whole office: Dash, Tracking, Jobs, Reports, Logs, Cards, People, and Settings, plus the field app.

**Office user** sees Dash, Tracking, Jobs, Settings, and the field app. They can book jobs and watch purchases. They cannot open People, Cards, Reports, or Logs.

**Road user** sees the field app: Home, Buy, Jobs, and Settings. They only see job cards assigned to them.

## Field app

Home has two actions: make a purchase, or open an assigned job.

### Buying

A purchase has four steps.

1. **Slip.** Tap the camera icon inside the photo box and photograph the till slip. The app reads the slip and keeps only the fields it found, such as the total, amount, date, notes, and shop. There is no shop step. If the slip has no card number, pick one of the cards an admin saved.
2. **Item.** Photograph what was bought. Continue takes the phone’s location in the background. The purchase is not saved without a GPS fix. If location fails, the screen says “Please Try Again”.
3. **Details.** Attach the purchase to a job card, or leave it unattached. Add a short description.
4. **Confirm.** Check the details and save.

### Jobs

The Jobs list shows only cards assigned to the signed-in person. Open one to see the customer, job type, meter, address, phone, expected time, and travel buffer.

**Start** photographs the existing meter. The app reads the meter number into a field the tech can correct, and it stores that number with the photo. The job does not start without a GPS fix. If location fails, the screen says “Please Try Again”.

After the job has started, notes can be typed or recorded. Each note stores a GPS fix.

**Finish job** needs two more photos, each with its own GPS fix: the new meter, and the job site so the office can see that the work is neat. The job is marked finished only after both photos are saved, and the finish time is stored.

Invoices are hidden in the field app for now.

## Office

**Dash** shows real purchases and open jobs: top buyers, shops, a map, and a table you can search and export.

**Tracking** is the purchase map and list.

**Jobs** is where office staff create a job card and place it on the week calendar.

- Set the expected start, expected end, and a travel buffer in minutes. The buffer is the drive after the job, drawn as its own block so the next booking does not sit on top of the trip.
- Click an open hour to place an existing job card on that time.
- Each block shows the job title, who it is assigned to, and the expected start and end. A green line marks when the field user pressed Done.
- A new booking is refused if it overlaps that person’s job or their travel buffer. Finishing the job frees them for another booking.

**Reports** and **Logs** are admin only. Reports summarise invoices and purchases. Logs are sign-in events.

**Cards** is admin only. Add a card name and its last four digits. Field users can choose that card when a slip scan misses the number.

**People** is admin only. Create users, edit them, change passwords, and delete them. You cannot delete yourself or the last admin.

**Settings** is available to every signed-in person. It shows the account, the notification tone, and three looks that stay on this browser: Covara Default (navy and blue), Covara NightOwl (dark purple, including the map), and Covara Finance (green and cream).

On a phone, the office navigation sits along the bottom. On a larger screen it stays in the side bar.

