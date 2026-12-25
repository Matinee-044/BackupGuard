# BackupGuard

ระบบตรวจสอบและติดตามสถานะไฟล์สำรองข้อมูล (Backup Monitoring System) พัฒนาด้วย React, Node.js และ PostgreSQL

## Features

- Dashboard แสดงภาพรวมการสำรองข้อมูล
- จัดการ Backup Sources
- ตรวจสอบประวัติการ Backup
- ตรวจสอบขนาดไฟล์และความผิดปกติของข้อมูล
- แจ้งเตือนผ่าน Notification Center และ Microsoft Teams
- ตั้งเวลาการตรวจสอบ Backup
- รายงานผลการตรวจสอบ
- Restore Verification

## Technology Stack

**Frontend**
- React
- Vite
- Tailwind CSS
- Axios
- React Router

**Backend**
- Node.js
- Express.js
- PostgreSQL
- Microsoft Graph API

## Requirements

- Node.js และ npm
- PostgreSQL
- Git
- Microsoft Graph API credentials สำหรับการเชื่อมต่อ OneDrive
- Microsoft Teams Webhook หากต้องการใช้ Teams Notifications

## Installation

### 1. Clone Repository

```bash
git clone https://github.com/Matinee-044/BackupGuard.git
cd BackupGuard
```

### 2. Install Frontend Dependencies

```bash
npm install
```

### 3. Install Backend Dependencies

```bash
cd backend
npm install
```

### 4. Configure Environment Variables

สร้างไฟล์ `.env` ภายในโฟลเดอร์ `backend` โดยคัดลอกค่าตั้งต้นจาก `.env.example`

ตั้งค่าการเชื่อมต่อ PostgreSQL, OneDrive และบริการอื่นตามสภาพแวดล้อมที่ใช้งาน

สำหรับ Frontend ให้สร้าง `.env` ที่โฟลเดอร์หลัก โดยกำหนด:

```env
VITE_API_BASE_URL=http://localhost:5000/api
```

ห้ามนำไฟล์ `.env` ที่มีข้อมูลจริงขึ้น GitHub

### 5. Configure PostgreSQL

สร้างฐานข้อมูล PostgreSQL สำหรับ BackupGuard และกำหนดค่าการเชื่อมต่อใน Backend `.env`

ตรวจสอบไฟล์ Schema และ Migration ในโฟลเดอร์ `backend` ก่อนนำไปใช้กับฐานข้อมูลเป้าหมาย โดยเฉพาะฐานข้อมูลบริษัท

### 6. Start Backend

จากโฟลเดอร์ `backend`:

```bash
npm run dev
```

Backend default URL:

`http://localhost:5000`

Health Check:

`http://localhost:5000/api/health`

### 7. Start Frontend

เปิด Terminal อีกหน้าต่าง จากโฟลเดอร์หลัก:

```bash
npm run dev
```

เปิด URL ที่ Vite แสดงใน Terminal

## Environment Configuration

ดูตัวแปรที่จำเป็นได้จาก `backend/.env.example` และ `.env.example`

ค่า Environment ต้องกำหนดให้ตรงกับฐานข้อมูลและบริการที่ผู้ดูแลระบบจัดเตรียมให้

## Testing

ดูขั้นตอนทดสอบระบบได้ที่ [TESTING_GUIDE.md](TESTING_GUIDE.md)

## Project Structure

```text
BackupGuard/
├── backend/
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── migration/
│   ├── routes/
│   ├── scripts/
│   ├── services/
│   └── tests/
├── public/
├── src/
│   ├── components/
│   ├── i18n/
│   ├── pages/
│   ├── services/
│   └── utils/
├── .env.example
├── package.json
└── README.md
```

## Security

- Never commit real `.env` files.
- Keep database credentials and API secrets private.
- Use authorized database accounts.
- Do not expose company database credentials in public repositories.

## Repository

https://github.com/Matinee-044/BackupGuard