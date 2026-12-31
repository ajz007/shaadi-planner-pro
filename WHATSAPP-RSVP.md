# WhatsApp RSVPs

Organizers send an RSVP invitation from one business WhatsApp number. The guest taps **Yes, all of us**, **Can't come** or **Choose functions**, and the reply is saved in the household's RSVPs and the Guest List. Sending a link by hand still works exactly as before.

It uses Meta's official WhatsApp Cloud API. It is off unless `SHAADI_WHATSAPP_RSVP=1`.

## What it does

- Sends one invitation to each household that has an RSVP link and hasn't been sent it. The first guest by name with a clear mobile number gets it.
- **Yes** and **Can't come** answer for everyone on the link, for every function that link shows. Hidden family-only functions are not changed. **Choose functions** sends the household's private page.
- Confirms what is saved, with a link to change it and to add arrival, pickup and stay.
- Shows waiting, sent, delivered, read and not delivered. A message that isn't delivered puts the household back under "not marked as sent", so its link can be shared by hand.
- If the organizer leaves the box ticked, reminds households that haven't replied after 3 days and again 4 days later. None go out from the wedding day on.
- Sends invitations and reminders only from 9 am to 8 pm in the wedding's time zone.
- `STOP` ends messages to that number for every wedding. `START` turns them back on.
- Nobody reads the sending number. Any other message gets one reply a day with the household's link. What guests type is not stored.

## Before you turn it on

1. **Get a separate number.** Use one that isn't registered on WhatsApp or the WhatsApp Business app. Don't move the support number here: customers' messages to it would only get the automatic reply above.
2. In [Meta for Developers](https://developers.facebook.com/), create a Business app, add WhatsApp and register the number. Meta also gives a free test number, which can message only the numbers you add in its settings.
3. Start **business verification**. New accounts can message about 250 different people in 24 hours until they qualify for more.
4. Add a payment method. Meta charges for each delivered message.
5. Create a **system user** access token with `whatsapp_business_messaging` and `whatsapp_business_management`. The temporary token in the dashboard expires within a day.
6. Create both templates below and wait for approval.
7. Set the variables, deploy, then in Meta set the webhook to `https://<your domain>/api/whatsapp/webhook` with your verify token, and subscribe to **messages**.
8. Add how WhatsApp messages are handled to the privacy page: the number and name are sent to Meta, delivery status is kept with the wedding, and opt-outs are kept after it is deleted. This isn't written yet.

### Templates

Create both in English (`en`). Expect Meta to class them as Marketing. Add three **Quick reply** buttons to each, in this order: `Yes, all of us`, `Can't come`, `Choose functions`. The order matters.

`wedding_rsvp_invite`

> Namaste {{1}}! You are invited to {{2}} on {{3}}. Will you join us? Tap a button below to reply. Send STOP to stop these messages.

`wedding_rsvp_reminder`

> Namaste {{1}}! A gentle reminder to reply to your invitation to {{2}} on {{3}}. Tap a button below. Send STOP to stop these messages.

Samples: `Sharma family`, `Aarav weds Meera`, `14 February 2027`.

## Settings

| Variable | Value |
| --- | --- |
| `SHAADI_WHATSAPP_RSVP` | `1` turns it on |
| `SHAADI_WHATSAPP_PHONE_NUMBER_ID` | The number's **ID** from Meta, not the phone number |
| `SHAADI_WHATSAPP_ACCESS_TOKEN` | The system user token |
| `SHAADI_WHATSAPP_APP_SECRET` | The Meta app's secret, which proves webhooks are from Meta |
| `SHAADI_WHATSAPP_VERIFY_TOKEN` | A random text of 16 characters or more that you also enter in Meta |
| `SHAADI_WHATSAPP_SENDERS` | Google emails that may send, separated by commas. Empty means nobody |
| `SHAADI_WHATSAPP_DAILY_LIMIT` | Different people to message first in 24 hours. Default `250` |
| `SHAADI_WHATSAPP_INVITE_TEMPLATE`, `SHAADI_WHATSAPP_REMINDER_TEMPLATE` | Only if you used other names |
| `SHAADI_WHATSAPP_TEMPLATE_LANGUAGE` | Default `en` |
| `SHAADI_WHATSAPP_API_VERSION` | Default `v26.0` |

A missing setting leaves the feature off and is named in the log. The site still starts.

## Turning it off

Unset `SHAADI_WHATSAPP_RSVP` and deploy. Nothing more is sent, waiting messages stay in the database, and buttons in messages already sent stop working. Links keep working. If it is turned on again, invitations older than 7 days are cancelled instead of sent.

Migration 076 only adds tables. An older version of the app ignores them.

## Not included yet

Collecting arrival details inside the chat, Hindi templates, sending from a planner's own number, voice calls and answering guests' questions.
