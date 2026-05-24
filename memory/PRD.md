# Precision Auto Estimator - PRD

## Original Problem Statement
Automotive Service Estimation Tool for a premium independent vehicle repair shop specializing in BMW and MINI. The tool must perform real-time automated pricing calculations with specific business rules.

## User Personas
1. **Admin (Service Manager Owner)** - Full access, can edit pricing matrix, manage quotations
2. **User (Service Manager)** - Create/save/export quotations, view pricing rules (read-only)

## Core Requirements (Static)
- Multi-user authentication with role-based access (admin/user)
- Header with Customer Name, Vehicle Model/Year, Job Card Number
- Dynamic line items table with Add/Delete row capability
- Auto-calculated unit price based on 4 business rules:
  - **Diagnostic/Software**: hours × 300 AED
  - **Labor (Volume-Discount Grid)**: 0-5h @200, 5.1-10h @180, 10.1+h @150 AED/hr
  - **Standard Part (Sliding Matrix)**: Tiered markup (3.0x → 1.25x based on cost)
  - **High-Visibility Part**: 12% fixed GP (cost ÷ 0.88)
- Live summary: Total Labor, Total Parts, Subtotal, VAT 5%, Grand Total, GP%
- Save quotations to MongoDB for later retrieval
- Browser-based client-side PDF export (hides cost prices)
- **Editable pricing matrix (admin-only)** with flexible add/remove tiers

## What's Been Implemented (2026-02-24)

### Backend (FastAPI + MongoDB)
- JWT-based auth with httpOnly cookies (secure=True for HTTPS)
- `/api/auth/*` - register, login, logout, me, refresh, forgot/reset password
- `/api/quotations` - CRUD endpoints (user-scoped)
- `/api/settings/pricing` - GET (all users), PUT (admin only), POST reset
- Admin seeding on startup (admin@precisionauto.com / admin123)
- Default pricing settings seeded on startup
- Brute-force login protection (5 attempts → 15 min lockout)
- MongoDB indexes (users.email unique, password_reset TTL)

### Frontend (React + Shadcn/UI + Tailwind)
- Login/Register pages with hero image (Swiss/High-Contrast design)
- Dashboard with dynamic line items table & real-time calculations
- Saved Quotations list page (view/delete)
- **Pricing Settings page** - admin can edit all 4 pricing rules, add/remove tiers
- PDF export using jsPDF (client-side, customer-facing format)
- Role-based UI (Settings button only visible to admins)

## Tech Stack
- Backend: FastAPI, Motor (async MongoDB), PyJWT, bcrypt
- Frontend: React 19, React Router 7, Axios, jsPDF, Shadcn/UI, Tailwind
- Auth: JWT with httpOnly cookies + Bearer fallback
- Design: Swiss & High-Contrast (Outfit + Inter fonts, grid borders, sharp edges)

## Test Credentials
- Admin: admin@precisionauto.com / admin123
- (Regular users can register via UI)

## Backlog / Next Tasks

### P0 - None (MVP fully complete)

### P1 - High Value Enhancements
- Edit existing saved quotation (currently view-only on list)
- Internal labor cost field in pricing settings for accurate GP calculation
- Server-side validation of tier non-overlap (currently first-match wins)
- Customer/vehicle history lookup
- Email quotation to customer

### P2 - Nice-to-Have
- Multi-currency support
- Quotation versioning/history
- Export quotations list to Excel/CSV
- Print-optimized stylesheets
- Company logo & branding customization in PDF
- Quotation status workflow (Draft → Sent → Approved → Invoiced)
- Multi-shop / multi-tenant support
- Detailed audit log of pricing matrix changes
