# den. sign-in emails

Pasted into Supabase → Authentication → Emails (switch the Body to **Source**).
Editing templates needs custom SMTP to be on (Step 4b). If you change a file here, paste it again.

| Supabase template | File | Subject |
|---|---|---|
| Magic link | `magic-link.html` | `your den. code: {{ .Token }}` |
| Confirm signup | `confirm-signup.html` | `welcome to den. your code: {{ .Token }}` |

- `{{ .Token }}` is where Supabase puts the 6-digit code.
- Never add a link (`{{ .ConfirmationURL }}`): with a link in the email, people could sign in
  by clicking it instead of typing the code.
- Emails are built with tables and inline styles on purpose: Gmail and Outlook ignore most
  modern CSS. Figtree shows in Apple Mail / iOS; others fall back to a system font.
