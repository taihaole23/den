# den. sign-in emails

Pasted into Supabase → Authentication → Emails (switch the Body to **Source**).
Editing templates needs custom SMTP to be on (Step 4b). If you change a file here, paste it again.

| Supabase template | File | Subject |
|---|---|---|
| Magic link | `magic-link.html` | `your den. code: {{ .Token }}` |
| Confirm signup | `confirm-signup.html` | `welcome to den. your code: {{ .Token }}` |
| Change email address | `change-email.html` | `your new den. email code: {{ .Token }}` |
| Email address changed (security notification, optional) | `email-changed.html` | `your den. email changed` |

- `{{ .Token }}` is where Supabase puts the 6-digit code.
- `{{ .NewEmail }}` (change email only) is the address you're moving to. "Secure email change" is
  OFF, so this email goes only to the new address.
- In "Email address changed", `{{ .OldEmail }}` is the old address (the one it's sent to) and
  `{{ .Email }}` is the new one. It has no code. Its last line tells people to change
  their email back in the app, or write to `support@ericzhong.ca`, which must be a real inbox.
- Never add a link (`{{ .ConfirmationURL }}`): with a link in the email, people could sign in
  by clicking it instead of typing the code.
- Emails are built with tables and inline styles on purpose: Gmail and Outlook ignore most
  modern CSS. Figtree shows in Apple Mail / iOS; others fall back to a system font.
