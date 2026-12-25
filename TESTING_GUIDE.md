# BackupGuard - Testing Guide

## 1. Preparation

Before testing, ensure that:

- Node.js and npm are installed.
- PostgreSQL is running.
- Backend environment variables are configured.
- The configured database is accessible.
- Microsoft Graph credentials are configured if testing OneDrive integration.

## 2. Start the Application

### Backend

Open a terminal in the `backend` directory:

```bash
npm run dev
```

Verify that the backend starts successfully and connects to PostgreSQL.

### Frontend

Open another terminal in the project root:

```bash
npm run dev
```

Open the local URL displayed by Vite.

## 3. API Health Check

Open:

`http://localhost:5000/api/health`

Expected result:

- HTTP 200
- `success` is true
- API status is Online

## 4. Functional Testing

| No. | Module | Test procedure | Expected result |
|---|---|---|---|
| 1 | Login | Open the Login page and test the configured login flow | Login behavior matches the configured authentication implementation |
| 2 | Dashboard | Open Dashboard | Backup summary and available statistics are displayed |
| 3 | Backup Sources | Open Backup Sources | Configured backup sources are displayed |
| 4 | Backup History | Open Backup History | Available scan history is displayed |
| 5 | Backup Schedule | Open Backup Schedule | Available schedules are displayed |
| 6 | Size Monitoring | Open Backup Size Monitoring | Available size checks and alerts are displayed |
| 7 | Notifications | Open Notification Center | Available notifications are displayed |
| 8 | Reports | Open Reports | Available report information is displayed |
| 9 | Restore Verification | Open Restore Verification | Verification interface and available results are displayed |

## 5. OneDrive Integration Testing

1. Verify Microsoft Graph credentials.
2. Verify the configured OneDrive user.
3. Verify the backup folder path.
4. Run a backup scan using an authorized test source.
5. Check scan results in Backup History.
6. Verify that the retrieved file information is displayed correctly.

Do not use production data for destructive testing.

## 6. Teams Notification Testing

1. Configure the authorized Teams webhook.
2. Trigger a supported test or scan notification.
3. Verify that the notification is delivered to the configured Teams destination.

## 7. Database Verification

Verify that the application connects to the intended PostgreSQL database.

Check that:

- The database connection succeeds.
- The expected schema is available.
- Scan results can be retrieved.
- Monitoring information is displayed correctly.

Do not run database migrations or recalculation scripts against the company database without authorization.

## 8. Build Verification

From the project root:

```bash
npm run build
```

A successful build should complete without build errors.

## 9. Issue Reporting

When reporting an issue, include:

- Module name
- Steps to reproduce
- Expected result
- Actual result
- Error message or screenshot

Remove credentials, tokens and confidential company information before sharing logs or screenshots.

## 10. Completion

Record the test result for each module as:

- Pass
- Fail
- Not Tested

Document any issues found during testing.