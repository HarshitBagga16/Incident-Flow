# IncidentFlow — Real-Time Incident & Support Management Platform

IncidentFlow is a backend application for managing incidents and support workflows. It provides secure authentication, role-based access control, incident management APIs, refresh-token rotation, and automated testing.

## Features

- **Authentication:** User registration and login using bcrypt password hashing and JWT.
- **Refresh-token rotation:** Secure refresh-token storage, rotation, revocation, and reuse detection.
- **Role-based access control:** Admin, engineer, and viewer roles.
- **Incident management:** Create, retrieve, update, and archive incidents.
- **Ownership-based access:** Users can access their own incidents, with admin-level privileges.
- **Filtering and pagination:** Search and filter incidents by supported fields.
- **Input validation:** Request validation using Zod.
- **Security:** Helmet, CORS configuration, and rate limiting.
- **Logging:** Structured request logging with Pino and request IDs.
- **Centralized error handling:** Consistent error responses.
- **Graceful shutdown:** Handles termination signals and closes database connections.
- **Automated tests:** Unit and integration tests using Jest and Supertest.

## Tech Stack

| Category | Technology |
|---|---|
| Runtime | Node.js |
| Framework | Express.js |
| Database | PostgreSQL |
| ORM | Sequelize |
| Authentication | JWT, bcrypt |
| Validation | Zod |
| Security | Helmet, CORS, express-rate-limit |
| Logging | Pino |
| Testing | Jest, Supertest |

## Project Architecture

```text
src/
├── config/
│   ├── database.js
│   ├── cors.js
│   └── validateEnv.js
├── controllers/
├── middleware/
├── models/
├── routes/
├── services/
├── utils/
├── validators/
├── app.js
└── server.js

config/
migrations/
tests/
```

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/HarshitBagga16/Incident-Flow.git
cd Incident-Flow
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env` file in the project root.

```env
NODE_ENV=development
PORT=3001

DB_NAME=incidentflow
DB_USER=your_postgres_username
DB_PASSWORD=your_postgres_password
DB_HOST=localhost
DB_PORT=5432

JWT_SECRET=replace_with_a_secure_random_secret_at_least_32_characters
```

Use your own local PostgreSQL credentials. Never commit your `.env` file.

### 4. Create the database

Create a PostgreSQL database named `incidentflow`.

### 5. Run migrations

```bash
npx sequelize-cli db:migrate
```

### 6. Start the development server

```bash
npm run dev
```

The API will be available at:

```text
http://localhost:3001
```

Health check:

```text
GET /health
```

## API Overview

Base URL: `/api`

### Authentication

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/auth/register` | Register a user |
| POST | `/auth/login` | Authenticate a user |
| POST | `/auth/refresh` | Rotate refresh token |
| POST | `/auth/logout` | Revoke refresh token |

### Incidents

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/incidents` | Create an incident |
| GET | `/incidents` | List incidents |
| GET | `/incidents/:id` | Retrieve an incident |
| PATCH | `/incidents/:id` | Update an incident |
| DELETE | `/incidents/:id` | Archive an incident |

Protected endpoints require a valid access token:

```text
Authorization: Bearer <access_token>
```

## Testing

Run the automated test suite:

```bash
npm test
```

The project includes unit and integration tests covering authentication, refresh-token rotation, incident workflows, authorization, validation, rate limiting, CORS, and error handling.

## Security Notes

- Passwords are stored as bcrypt hashes.
- Refresh tokens are stored as SHA-256 hashes rather than plaintext.
- Access tokens have a short expiration time.
- Refresh-token rotation and reuse detection help protect sessions.
- Environment variables are validated during server startup.
- Sensitive fields are redacted from application logs.

## Future Improvements

- Redis-based caching and distributed rate limiting.
- Real-time incident updates using Socket.IO.
- Docker and Docker Compose support.
- CI/CD pipeline with GitHub Actions.
- API documentation using Swagger/OpenAPI.
- Monitoring and observability.

## Author

Harshit Bagga

GitHub: https://github.com/HarshitBagga16