# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in Advocate Desk, please report it responsibly:

- **Do not** open a public GitHub issue with exploit details or sensitive data.
- Contact the repository maintainer directly with a description of the issue, steps to reproduce, and potential impact.

## Security Best Practices for Deployment

- Always set strong, unique `JWT_SECRET` values in `api/.env`.
- Never use production Razorpay (`rzp_live_`), SMTP, or database credentials in local or staging environments.
- Ensure `api/uploads/` and `*.db` files are never exposed publicly.
