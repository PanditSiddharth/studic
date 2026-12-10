# 🎓 Studic - Modern Educational Platform

> A full-stack learning platform for structured courses, protected articles, and downloadable digital products.


![Next.js](https://img.shields.io/badge/Next.js-16.4-black?logo=next.js)
![React](https://img.shields.io/badge/React-19.3-61dafb?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5.0-3178c6?logo=typescript)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-3.4-38b2ac?logo=tailwindcss)
![MongoDB](https://img.shields.io/badge/MongoDB-8.9-00ed64?logo=mongodb)
![License](https://img.shields.io/badge/License-MIT-green)

---

## ✨ Key Features

### 🎯 Core Functionality
- **📚 Course Management** - Create, publish, and manage comprehensive courses with rich content
- **📝 Blog Platform** - Write articles with Markdown, syntax highlighting, table-of-contents navigation, related content, and SEO metadata
- **🔐 Content Visibility** - Draft/private articles stay hidden; public, free, paid, and unlisted access is enforced server-side
- **🛍️ Digital Products** - Sell downloadable files independently or bundle them with courses
- **💳 Commerce** - Course/product orders (Razorpay and PayU), enrollment access, purchase history, and protected downloads
- **🔍 Search** - Search and discover courses, articles, and products from the application UI
- **🔔 Notifications** - In-app notifications streamed over SSE, plus Web Push

### 👤 User Management
- **🔐 Authentication** - Credentials (with device-trust OTP), Google, Google One Tap, and GitHub sign-in via Auth.js (NextAuth v5)
- **👨‍💼 Admin Dashboard** - Comprehensive analytics and content management interface
- **✨ Admin AI Studio** - Draft articles/products with local or hosted AI providers, validate bulk JSON, and review before publishing
- **💰 User Profiles** - Transaction history, purchase management, and account settings
- **📧 Email Notifications** - Automated emails for orders, reviews, and queries

### 🎨 User Experience
- **🌓 Dark/Light Mode** - Theme persistence with next-themes
- **📱 Responsive Design** - Mobile-first approach with Tailwind CSS
- **♿ Accessibility** - Radix UI primitives, responsive layouts, and reduced-motion support
- **✨ Motion Design** - Framer Motion animations with reduced-motion handling
- **⚡ Performance** - Next.js App Router, Server Components, image optimization, and code splitting

### 🔧 Developer Experience
- **📦 Type Safety** - Full TypeScript implementation with Zod validation
- **🎨 Component Library** - Radix UI + Tailwind CSS for consistent, accessible UI
- **🪝 Custom Hooks** - Reusable hooks for products, reviews, users, and more
- **🗄️ Database Validation** - MongoDB schemas with Mongoose for data integrity

---

## 🛠️ Tech Stack

### Frontend
- **Framework**: [Next.js 16.4](https://nextjs.org) with Turbopack
- **UI Library**: [React 19.3](https://react.dev)
- **Styling**: [Tailwind CSS](https://tailwindcss.com) + Custom SCSS
- **Components**: [Radix UI](https://radix-ui.com) primitives and reusable local UI components
- **Forms**: [React Hook Form](https://react-hook-form.com) + [Zod](https://zod.dev)
- **State Management**: [Zustand](https://zustand-demo.pmnd.rs)
- **Icons**: [Lucide React](https://lucide.dev) + [React Icons](https://react-icons.github.io/react-icons)

### Backend
- **Database**: [MongoDB](https://www.mongodb.com) with [Mongoose](https://mongoosejs.com)
- **Authentication**: [Auth.js / NextAuth 5](https://authjs.dev)
- **Email**: [Nodemailer](https://nodemailer.com) (Brevo SMTP)
- **Payments**: Razorpay and PayU
- **File Upload**: [Cloudinary](https://cloudinary.com)

### Tools & Libraries
- **Type Checking**: TypeScript + tsc
- **Linting**: ESLint + Next.js config
- **Validation**: Zod schemas
- **HTTP Client**: Axios
- **Security**: Auth.js, Zod, server-side authorization, security headers, and request throttling
- **Code Highlighting**: Highlight.js + Rehype Plugins
- **Animations**: Framer Motion
- **Carousels**: Embla Carousel

---

## 📂 Project Structure

```
studic/
├── app/                          # Next.js App Router
│   ├── (app)/                   # Main application routes
│   │   ├── page.tsx             # Homepage with hero section
│   │   ├── auth/                # Sign-in / sign-up screen
│   │   ├── courses/             # Course listing and details
│   │   ├── blogs/               # Blog management
│   │   ├── contact/             # Contact form
│   │   └── ...                  # Additional pages
│   ├── admin/                   # Admin dashboard
│   │   ├── page.tsx             # Analytics overview
│   │   ├── (add)/               # Add new content
│   │   ├── (show)/              # Manage existing content
│   │   └── make-admin/          # Admin promotion panel
│   ├── api/                     # API routes (auth, notifications stream, payments + webhooks, cron, gated downloads)
│   ├── sitemap.ts               # Database-backed public sitemap
│   ├── robots.ts                # Crawler rules and sitemap location
│   └── layout.tsx               # Root layout with providers
│
├── components/                   # React components
│   ├── auth/                    # Auth screen and Google One Tap
│   ├── product/                 # Product-related components
│   │   ├── product-form.tsx     # Add/edit product form
│   │   ├── product-card.tsx     # Product display card
│   │   └── ...                  # Other product components
│   ├── navbar/                  # Navigation components
│   ├── sidebar/                 # Sidebar navigation
│   ├── ui/                      # Reusable UI components
│   ├── Cards.tsx                # Blog/Course card components
│   └── ...
│
├── server-functions/            # Server actions (Server Components)
│   ├── product.ts               # Product operations
│   ├── blog.ts                  # Blog operations
│   ├── course.ts                # Course operations
│   ├── user.ts                  # User operations
│   ├── mailer.ts                # Email service
│   └── ...
│
├── modals/                      # MongoDB models & schemas
│   ├── product.model.ts         # Product schema
│   ├── user.model.ts            # User schema
│   ├── blog.model.ts            # Blog schema
│   ├── course.model.ts          # Course schema
│   ├── zod.ts                   # Zod validation schemas
│   └── ...
│
├── hooks/                       # Custom React hooks
│   ├── use-products.ts          # Products data hook
│   ├── use-users.ts             # Users data hook
│   └── ...
│
├── auth.ts                      # Auth.js instance, callbacks (signIn / jwt / session)
├── auth_config.ts               # Providers and session-cookie configuration
├── connectDB.ts                 # MongoDB connection
├── proxy.ts                     # Next.js 16 request proxy: route redirects, admin guard, rate limiting
├── lib/                         # Shared SEO, security, rate-limit, notification and OTP utilities
├── store.ts                     # Zustand store setup
├── types.ts                     # TypeScript type definitions
├── vercel.json                  # Vercel function limits and cron schedule (not used on a VPS)
└── tailwind.config.ts           # Tailwind configuration
```

---

## 🚀 Getting Started

### Prerequisites
- **Node.js 24.x** (the project engine range is `>=24.0.0 <25.0.0`)
- **MongoDB** instance (local or Atlas)
- **Git** for version control
- **Cloudinary** account for media and file uploads

### Installation

1. **Clone the repository**
```bash
git clone https://github.com/PanditSiddharth/studic.git
cd studic
```

2. **Install dependencies**
```bash
npm install
# or
bun install
```

> The repository includes both `package-lock.json` and `bun.lock`. Use one package manager consistently.

3. **Configure environment variables**

Copy `.env.example` to `.env.local` and fill it in. `.env.example` is the source of truth for
variable names; the main groups are:

```env
# MongoDB
URI=mongodb_connection_string

# Auth.js / NextAuth
AUTH_SECRET=long_random_secret
NEXTAUTH_SECRET=long_random_secret
AUTH_URL=http://localhost:3000
NEXTAUTH_URL=http://localhost:3000
AI_SETTINGS_ENCRYPTION_KEY=long_random_secret_for_encrypting_saved_ai_provider_keys
SUPER_ADMIN_EMAILS=admin@example.com

# OAuth providers
AUTH_GOOGLE_ID=google_client_id
AUTH_GOOGLE_SECRET=google_client_secret
AUTH_GITHUB_ID=github_client_id
AUTH_GITHUB_SECRET=github_client_secret

# Cloudinary
NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=your_cloud_name
NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET=your_unsigned_upload_preset
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret

# Site and SEO
DOMAIN=https://www.example.com
NEXT_PUBLIC_DOMAIN=https://www.example.com
SKEY=your_payment_key
MID=your_payment_merchant_id

# Scheduled jobs and realtime (see "Scheduled jobs" below)
CRON_SECRET=long_random_cron_secret
REALTIME_POLL_MS=4000            # optional
CHAT_REALTIME_POLL_MS=2500       # optional
REALTIME_STREAM_SECONDS=45       # optional, SSE stream length before the client reconnects

# Razorpay
RAZORPAY_KEY_ID=your_razorpay_key_id
RAZORPAY_KEY_SECRET=your_razorpay_key_secret
NEXT_PUBLIC_RAZORPAY_KEY_ID=your_razorpay_key_id
# Webhook URL: https://<domain>/api/razorpay/webhook (events: payment.captured, order.paid)
RAZORPAY_WEBHOOK_SECRET=secret_you_set_when_creating_the_razorpay_webhook

# PayU (Key Salt comes from PayU dashboard > Payment Gateway; it is NOT the webhook secret)
# Webhook URL: https://<domain>/api/payu/webhook
PAYU_ENV=test            # or "live"
PAYU_KEY=your_payu_key
PAYU_SALT=your_payu_key_salt
PAYU_CLIENT_ID=optional_payu_oauth_client_id
PAYU_CLIENT_SECRET=optional_payu_oauth_client_secret
# Payment options shown at checkout: "razorpay,payu", "razorpay" or "payu"
NEXT_PUBLIC_PAYMENT_PROVIDERS=razorpay,payu

# Web Push (generate with: npx web-push generate-vapid-keys)
NEXT_PUBLIC_VAPID_PUBLIC_KEY=your_vapid_public_key
VAPID_PRIVATE_KEY=your_vapid_private_key
VAPID_SUBJECT=mailto:support@example.com

# Brevo SMTP credentials used for login and verification codes
BREVO_SMTP_HOST=smtp-relay.brevo.com
BREVO_SMTP_PORT=587
BREVO_SMTP_USER=your_brevo_smtp_login
BREVO_SMTP_PASS=your_brevo_smtp_key
NO_REPLY_EMAIL=your_verified_sender_email

# Self-hosted only (see "Self-hosted deployment")
PORT=3107
NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=output_of__openssl_rand_-base64_32
```

Do not commit `.env`, `.env.local`, or any secret values. For local development, `DOMAIN` and
`NEXT_PUBLIC_DOMAIN` can both be `http://localhost:3000`. `NEXT_PUBLIC_*` values are exposed to
the browser, so never put private credentials in them. Set the Razorpay key ID in
`NEXT_PUBLIC_RAZORPAY_KEY_ID`; keep `RAZORPAY_KEY_SECRET` server-only. Configure both keys in
your Razorpay test account to test product or course checkout.

`AI_SETTINGS_ENCRYPTION_KEY` should be a separate random secret and must stay the same between
deployments so saved AI provider keys can be decrypted. If it is unset, AI Studio falls back to
`NEXTAUTH_SECRET`. Configure the same value in local `.env.local` and the deployment environment.
Provider API keys are entered in the admin-only `/admin/ai` settings and stored encrypted in MongoDB.
Local Ollama profiles default to `http://localhost:11434`; this works only when the Studic server can
reach that machine. For remote deployments, use a reachable private endpoint or a hosted provider.
Provider quotas and free tiers vary; the app does not promise free inference or image generation.

For Vercel deployments, add the Brevo variables to the project's Environment Variables for each
target environment (Production, Preview, and/or Development), then redeploy. Use Brevo SMTP
credentials (the SMTP key, not the API key or account password), and set `NO_REPLY_EMAIL` to a
sender address verified in Brevo. `USER_MAIL` and `MAIL_PASSWORD` remain supported as legacy
fallbacks for the SMTP login and password.

4. **Run the development server**
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser. The development server uses
Turbopack; use `npm run dev:webpack` if you need to compare Webpack behavior.

---

## 📦 Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Next.js 16 dev server with Turbopack (default) |
| `npm run dev:webpack` | Start dev server using Webpack for compatibility testing |
| `npm run wdev` | Alias for `npm run dev` |
| `npm run build` | Build for production |
| `npm start` | Start production server |
| `npm run type` | Run TypeScript type checking |
| `npm run lint` | Run ESLint checks |

---

## 🎯 Core Features Breakdown

### 📚 Course Management
- Rich content editor for course materials
- File uploads with Cloudinary integration
- Progress tracking for enrolled students
- Course categorization and tagging

### 📝 Blog System
- Markdown editor with preview and syntax highlighting
- Public, free, paid, private, draft, and unlisted visibility states
- Paid article access through eligible purchases/course enrollment
- Direct article layout with “On this page” navigation and related courses/articles
- SEO-friendly metadata, canonical URLs, Open Graph/Twitter cards, JSON-LD, sitemap, and robots rules

### 🛍️ Product Management
- Digital file hosting and management
- Server-side ownership/enrollment checks before download URLs are revealed
- Independent product purchases and course-bundled product access

### 💳 E-Commerce Features
- Secure payment processing (Razorpay and PayU)
- Order management system
- Transaction history
- Receipt and confirmation emails

### 📊 Admin Analytics
- User growth metrics
- Revenue tracking
- Content performance
- Transaction analytics

### ✨ Admin AI Studio
- Configure local Ollama, OpenAI, Gemini, Claude, and custom OpenAI-compatible text providers
- Generate product/article content into a persistent review queue; AI output is never auto-published
- Optionally generate thumbnails through a configured image-capable provider and upload them to Cloudinary as 1280×720 images
- Import arrays of typed product/article JSON or `{ "products": [], "articles": [] }`; validation reports invalid rows before they enter the queue
- Save reviewed items as normal catalogue drafts, then finish and publish them manually in the existing editors

Example JSON import:

```json
[
  {
    "type": "product",
    "title": "IGNOU revision notes",
    "description": "Verified summary of the downloadable resource.",
    "tags": ["IGNOU", "revision"],
    "price": 0,
    "fileLink": ""
  },
  {
    "type": "article",
    "title": "A focused study plan",
    "description": "A short article summary.",
    "content": "## Choose one goal\nWrite original article content here.",
    "category": ["study-skills"],
    "tags": ["study plan"]
  }
]
```

---

## 🔒 Security Features

- ✅ Auth.js for secure authentication (JWT sessions in a custom `user` cookie)
- ✅ Suspended/deleted accounts rejected during credentials and OAuth sign-in
- ✅ Sign-in fails (no session cookie) if the Studic user record cannot be loaded, so a database hiccup never leaves a "logged in but empty" session
- ✅ MongoDB schema validation with Mongoose
- ✅ Zod runtime validation and length limits for public contact submissions
- ✅ Server-side authorization for articles, courses, products, and downloads
- ✅ Rate limiting for login, registration, contact submissions, downloads, and sensitive routes
- ✅ Security headers including CSP, frame protection, MIME sniffing protection, and referrer policy
- ✅ Secure session management
- ✅ OAuth2 integration (Google, GitHub)
- ✅ Environment variable protection

Application throttling is an abuse-control layer, not a substitute for network-level DDoS
protection. Production deployments should additionally use a CDN/WAF such as Cloudflare or a
hosting-provider WAF with distributed rate limiting.

### Rate limiting behind a proxy

`proxy.ts` throttles `/api/*`, `/admin`, and `/auth` at 120 requests per minute per client. The
client key is read from `cf-connecting-ip`, then `x-forwarded-for`, then `x-real-ip`. If none of
those reach the app, every visitor would share one bucket and users would randomly get `429`
responses, so make sure your reverse proxy forwards them. The read-only Auth.js endpoints
`/api/auth/session`, `/api/auth/csrf`, and `/api/auth/providers` are excluded because `useSession()`
calls them on every focus and navigation. The limiter is in-memory and per process, so it is not
shared between multiple instances.

## 🔎 SEO and indexing

- `/sitemap.xml` is generated dynamically from published courses, public/free/paid articles,
  published products, and static public pages.
- `/robots.txt` allows public content and disallows admin, API, authentication, profile, chat,
  payment, and terminal routes.
- Private, draft, and unlisted articles are excluded from the sitemap.
- Article, course, and product pages provide route-specific metadata and structured data.

---

## ⏰ Scheduled jobs

Two endpoints do background work and are protected by `CRON_SECRET`:

| Endpoint | Purpose |
|----------|---------|
| `/api/cron/notifications` | Processes queued notification jobs (push, email) |
| `/api/cron/cleanup-chat-media` | Deletes expired chat media |

Send the secret as `Authorization: Bearer <CRON_SECRET>` (the notifications endpoint also accepts
`x-cron-secret`).

- **Vercel:** schedules come from `vercel.json` (currently once a day at 00:00 UTC).
- **VPS:** `vercel.json` crons do **not** run, so these jobs never fire unless you schedule them
  yourself. Call the app directly on localhost so the request does not go through Cloudflare:

```bash
# crontab -e   (replace <CRON_SECRET>; the secret lives in ~/production/studic/.env)
*/5 * * * * curl -fsS -m 55 -H "Authorization: Bearer <CRON_SECRET>" http://127.0.0.1:3107/api/cron/notifications >/dev/null
15 0 * * *  curl -fsS -m 55 -H "Authorization: Bearer <CRON_SECRET>" http://127.0.0.1:3107/api/cron/cleanup-chat-media >/dev/null
```

Keep the secret out of shell history and world-readable files (for example, put the crontab lines
in a script with `chmod 700`). Test once with `curl -i` and expect `200`; `401` means the secret
does not match the one in `.env`.

---

## 🌐 Self-hosted deployment (VPS + nginx + Cloudflare)

Studic also runs on a plain VPS. The production layout is:

```
Browser ──► Cloudflare (SSL: Full strict) ──► nginx :443 ──► Next.js :3107 (127.0.0.1 only, run by pm2)
```

### 1. Environment

Put production variables in `~/production/studic/.env` (the deploy script never overwrites it).
Besides the variables above, set:

- `AUTH_URL`, `NEXTAUTH_URL`, `DOMAIN`, `NEXT_PUBLIC_DOMAIN` to the public `https://` URL.
- `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` to a fixed value (`openssl rand -base64 32`) and never change
  it between deployments. Without it every build gets new Server Action IDs, and visitors with an
  older cached page see `Failed to find Server Action`.
- In MongoDB Atlas → Network Access, allow the VPS IP address.
- Register the Razorpay and PayU webhook URLs (see the env block above) in their dashboards.

### 2. pm2

Keep the ecosystem file **outside** the app folder, otherwise `rsync --delete` removes it on deploy.
Example: `~/production/ecosystem.studic.config.cjs`

```js
module.exports = {
  apps: [{
    name: "studic",
    cwd: "/home/<user>/production/studic",
    script: "node_modules/next/dist/bin/next",
    args: "start -H 127.0.0.1 -p 3107",
    instances: 1,
    exec_mode: "fork",
    env: {
      NODE_ENV: "production",
      // The VPS has no IPv6 route; prefer IPv4 for outbound requests.
      NODE_OPTIONS: "--dns-result-order=ipv4first",
    },
  }],
};
```

```bash
pm2 startOrReload ~/production/ecosystem.studic.config.cjs --update-env
pm2 save
```

Binding to `127.0.0.1` keeps the app unreachable except through nginx.

### 3. nginx

`/etc/nginx/conf.d/00-websocket-map.conf`:

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      "";
}
```

`/etc/nginx/sites-available/studic` (symlinked into `sites-enabled`), main server block:

```nginx
server {
    listen 443 ssl;
    listen [::]:443 ssl;
    server_name studic.in;

    ssl_certificate     /etc/nginx/ssl/studic-origin.pem;
    ssl_certificate_key /etc/nginx/ssl/studic-private.key;

    # Auth.js sends large chunked Set-Cookie headers. Without these,
    # nginx answers 502 "upstream sent too big header" on /api/auth/session.
    proxy_buffer_size        32k;
    proxy_buffers            8 32k;
    proxy_busy_buffers_size  64k;
    large_client_header_buffers 4 32k;

    # Live notifications (SSE): no buffering, long timeout
    location /api/notifications/stream {
        proxy_pass http://127.0.0.1:3107;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 1h;
    }

    location / {
        proxy_pass http://127.0.0.1:3107;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
    }
}
```

Apply with `sudo nginx -t && sudo systemctl reload nginx`. Port 80 and `www.` should redirect to
`https://studic.in`.

### 4. Cloudflare

- SSL/TLS mode: **Full (strict)** with an Origin Certificate installed in nginx.
- Do not use "Cache Everything" for HTML or `/api/*`; add a **Bypass cache** rule for `/api/*`.
- Turn off Rocket Loader. Check that Bot Fight Mode does not challenge `POST /api/auth/callback/*`
  or the payment webhooks.
- **Purge Everything** after each deploy so visitors do not get stale JS chunks.
- Cloudflare Web Analytics injects `static.cloudflareinsights.com`; it is allowed in the CSP in
  `next.config.ts`. Disable auto-injection in Cloudflare if you do not want it.

### 5. Deploy

A GitHub workflow runs `~/deploy-studic.sh` on every push to `main`. The script pulls into
`~/test/studic`, runs `npm ci` and `npm run build`, then `rsync`s the result to
`~/production/studic` (excluding `.env` and `.git`) and runs `pm2 startOrReload`.

---

## 🩺 Troubleshooting (production)

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| Login "succeeds" but the UI still shows logged out; `/auth` redirects to `/courses`; console shows `Unexpected token '<' ... is not valid JSON` on `/api/auth/session` | nginx returns `502` because the session response header is bigger than its default buffers (`upstream sent too big header` in `/var/log/nginx/error.log`) | Add the `proxy_buffer*` and `large_client_header_buffers` settings from the nginx section above |
| Random `429 Too many requests` for all users | Proxy does not forward the client IP, so everyone shares one rate-limit bucket | Forward `X-Forwarded-For` / `CF-Connecting-IP` (see "Rate limiting behind a proxy") |
| Sign-in fails with `UserLookupFailed` in `pm2 logs` | MongoDB was unreachable during the sign-in callback | Check Atlas Network Access and `URI`; retry |
| `Failed to find Server Action` in `pm2 logs` | Browser has a page or JS from an older build | Set a fixed `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`, purge Cloudflare cache after deploy |
| `connect ENETUNREACH 2606:...` / `ETIMEDOUT` to external APIs | VPS has no IPv6 route | Run with `NODE_OPTIONS=--dns-result-order=ipv4first` |
| Razorpay `401 Authentication failed` | Wrong or mismatched `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` (test vs live) | Copy both from the same Razorpay mode, no quotes or spaces |
| Notifications/push never sent, chat media never cleaned up | Vercel crons do not run on a VPS | Add the crontab entries from "Scheduled jobs" |
| Console: `ERR_BLOCKED_BY_CLIENT` for ad scripts | Your own ad blocker | Expected; not a site error |

Useful commands:

```bash
pm2 logs studic --lines 100
sudo tail -n 50 /var/log/nginx/error.log
sudo grep -c "too big header" /var/log/nginx/error.log   # should stop increasing
seq 150 | xargs -I{} curl -s -o /dev/null -w "%{http_code}\n" https://studic.in/api/auth/session | sort | uniq -c   # expect only 200
```

---

## 📈 Performance Optimizations

- 🔥 **Turbopack**: Next-generation bundler for ultra-fast builds
- 📦 **Code Splitting**: Automatic route-based code splitting
- 🖼️ **Image Optimization**: Next.js Image component
- 📄 **Font Optimization**: Google Fonts integration
- ⚡ **Server Components**: Reduced client-side JavaScript
- 🎨 **CSS Optimization**: Tailwind's JIT compiler
- 🔄 **Streaming**: React Server Components streaming

---

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

---

## 📝 License

This project is licensed under the MIT License - see the LICENSE file for details.

---

## 👨‍💻 Author

**Siddharth Pandit**  
- GitHub: [@PanditSiddharth](https://github.com/PanditSiddharth)
- Email: [contact email if desired]

---

## 🙏 Acknowledgments

- [Next.js](https://nextjs.org) team for an amazing framework
- [Radix UI](https://radix-ui.com) for accessible components
- [Tailwind CSS](https://tailwindcss.com) for utility-first styling
- [MongoDB](https://mongodb.com) for flexible data storage
- All contributors and supporters

---

## 📞 Support

If you encounter any issues or have questions, please open an issue on GitHub or contact the author.

---

<div align="center">

### Made with ❤️ by Siddharth Sharma

⭐ If you find this project useful, please consider giving it a star!

</div>
