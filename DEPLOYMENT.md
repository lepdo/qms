# Deployment Guide for Lepdo Quotation App

## Prerequisites

Before deploying, ensure you have:

1. **Node.js** installed (version 14 or higher recommended)
2. **Firebase Project** with Firestore and Storage enabled
3. **Firebase Service Account** credentials
4. **Git** for version control (optional but recommended)

## Project Overview

- **Backend**: Express.js server
- **Database**: Firebase Firestore
- **Storage**: Firebase Cloud Storage
- **Frontend**: Static HTML/CSS/JS files in `public/` directory
- **Port**: 3000 (configurable via `PORT` environment variable)

---

## Deployment Options

### Option 1: Traditional VPS/Server

#### Step 1: Prepare Your Server

```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install PM2 for process management
sudo npm install -g pm2
```

#### Step 2: Deploy Your Application

```bash
# Clone your repository
git clone <your-repo-url>
cd <your-project-directory>

# Install dependencies
npm install

# Create environment file
cp .env.example .env  # Create this file with your credentials

# Start with PM2
pm2 start server.js --name "quotation-app"

# Configure PM2 to start on boot
pm2 startup
pm2 save
```

#### Step 3: Set Up Reverse Proxy (Nginx)

```bash
# Install Nginx
sudo apt install nginx -y

# Create Nginx configuration
sudo nano /etc/nginx/sites-available/quotation-app
```

Add this configuration:

```nginx
server {
    listen 80;
    server_name your-domain.com www.your-domain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

```bash
# Enable site and restart
sudo ln -s /etc/nginx/sites-available/quotation-app /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

---

### Option 2: Firebase Hosting (Recommended)

Since you're already using Firebase, this is the easiest option:

#### Step 1: Install Firebase CLI

```bash
npm install -g firebase-tools
```

#### Step 2: Initialize Firebase Hosting

```bash
# Login to Firebase
firebase login

# Initialize Firebase in your project
firebase init

# Select:
# - Hosting: Configure files for Firebase Hosting
# - Use an existing project: lepdo-793ba
# - What do you want to use as your public directory? public
# - Configure as a single-page app? No
# - Set up automatic builds and deploys with GitHub? Optional
```

#### Step 3: Update firebase.json

Create or update `firebase.json`:

```json
{
  "hosting": {
    "public": "public",
    "rewrites": [
      {
        "source": "/api/**",
        "function": "expressApp"
      },
      {
        "source": "**",
        "destination": "/index.html"
      }
    ],
    "ignore": [
      "firebase.json",
      "**/.*",
      "**/node_modules/**"
    ]
  }
}
```

#### Step 4: Deploy

```bash
firebase deploy --only hosting
```

---

### Option 3: Google Cloud Run (Scalable)

#### Step 1: Create Dockerfile

Create a `Dockerfile` in your project root:

```dockerfile
FROM node:18-alpine

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm ci --only=production

# Copy application files
COPY . .

# Create environment file (use secrets in production)
ENV PORT=8080
EXPOSE 8080

CMD ["node", "server.js"]
```

#### Step 2: Build and Deploy

```bash
# Build the image
docker build -t gcr.io/PROJECT_ID/quotation-app .

# Push to Google Container Registry
docker push gcr.io/PROJECT_ID/quotation-app

# Deploy to Cloud Run
gcloud run deploy quotation-app \
  --image gcr.io/PROJECT_ID/quotation-app \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated
```

---

### Option 4: Render.com (Free Tier)

#### Step 1: Prepare Your Repository

Create a `render.yaml` file:

```yaml
services:
  - type: web
    name: quotation-app
    env: node
    buildCommand: npm install
    startCommand: npm start
    envVars:
      - key: NODE_ENV
        value: production
      - key: PORT
        value: 10000
      # Add Firebase credentials as environment variables
```

#### Step 2: Connect to Render

1. Create account at [render.com](https://render.com)
2. Connect your GitHub repository
3. Add environment variables:
   - `FIREBASE_SERVICE_ACCOUNT` (your entire JSON as a string)
   - `PORT` (optional, defaults to 10000)
4. Deploy

---

### Option 5: Railway.app

#### Step 1: Deploy

```bash
# Install Railway CLI
npm i -g @railway/cli

# Login
railway login

# Initialize project
railway init

# Add environment variables
railway variables set FIREBASE_SERVICE_ACCOUNT='{"type":"service_account",...}'

# Deploy
railway up
```

---

## Environment Variables Required

Create a `.env` file (for local development):

```env
PORT=3000
FIREBASE_SERVICE_ACCOUNT={"type":"service_account","project_id":"lepdo-793ba","private_key_id":"...","private_key":"...","client_email":"...","client_id":"...","auth_uri":"...","token_uri":"...","auth_provider_x509_cert_url":"...","client_x509_cert_url":"..."}
```

### Getting Your Firebase Service Account

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Select your project `lepdo-793ba`
3. Go to **Project Settings** > **Service Accounts**
4. Click **Generate New Private Key**
5. Copy the JSON content

**Important**: Never commit this file to version control!

---

## Local Development

To run locally:

```bash
# Install dependencies
npm install

# Create .env file with your Firebase credentials
cp .env.example .env

# Start development server
npm start
```

The app will be available at `http://localhost:3000`

---

## Production Checklist

- [ ] All dependencies are in `package.json`
- [ ] Environment variables are set
- [ ] Firebase rules are configured for production
- [ ] CORS settings are appropriate for your domain
- [ ] Logging is configured
- [ ] SSL/TLS is enabled (use HTTPS in production)

---

## Troubleshooting

### Common Issues

1. **Firebase Connection Failed**
   - Verify your service account credentials
   - Check that Firebase project ID matches
   - Ensure Firestore and Storage APIs are enabled

2. **Port Already in Use**
   - Change the `PORT` environment variable
   - Kill the process using the port: `lsof -ti:3000 | xargs kill -9`

3. **Module Not Found**
   - Run `npm install` again
   - Check Node.js version compatibility

4. **Environment Variables Not Loading**
   - Ensure `.env` file is in project root
   - Restart the server after changing `.env`

### Logs

- **PM2**: `pm2 logs quotation-app`
- **Systemd**: `journalctl -u quotation-app -f`
- **Docker**: `docker logs <container-id>`

---

## Security Recommendations

1. **Never commit `.env` or service account keys**
2. **Use HTTPS in production**
3. **Set up proper CORS origins**
4. **Enable Firebase App Check**
5. **Regularly update dependencies**: `npm update`
6. **Set up monitoring and alerting**

---

## Support

For deployment issues:
1. Check the application logs
2. Verify all environment variables are set
3. Ensure Firebase project is properly configured
4. Test locally before deploying to production
