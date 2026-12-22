# Restaurant SaaS Platform

Multi-tenant, multi-branch QR-menu, order management, and AI sales analytics platform for restaurants and cafes (including **NANIM FOOD**, **Chayxana**, and other configurable venues).

## Features

- **Multi-Tenant / Multi-Branch Architecture**: Separate configurations, menus, orders, and QR codes per restaurant and branch.
- **Customer QR Menu**: Branch & table-aware digital menu with real-time order placement and waiter call.
- **Admin Panel**: Menu & category management, working hours, Excel report export (`exceljs`), and order status tracking.
- **AI Sales Analyst**: Powered by Google Gemini (`gemini-3.5-flash-lite`) via a secure Vercel Serverless Function (`/api/nanim-ai`) for sales insights and business recommendations.

## Tech Stack

- **Frontend:** React, Vite, Tailwind CSS
- **Database & Realtime:** Supabase
- **AI & Serverless:** Vercel Serverless Functions, Google Gemini API
- **Deployment:** Vercel

## Environment Variables

Configure these in your local `.env` and **Vercel Project Settings → Environment Variables**:

- `VITE_SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_ANON_KEY` — Supabase anon public key
- `GEMINI_API_KEY` — Google AI Studio API key (server-side only)

## Local Development

\`\`\`bash
npm install
npm run dev
\`\`\`
