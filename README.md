# Firefly Chat Application

A real-time chat application with multi-protocol routing support including Socket.IO, Firebase, Multicast, and Bluetooth.

## Demo Video

[![Watch the demo](https://img.youtube.com/vi/Ej46y60aDQU/0.jpg)](https://www.youtube.com/watch?v=Ej46y60aDQU)

Watch it on YouTube: [https://www.youtube.com/watch?v=Ej46y60aDQU](https://www.youtube.com/watch?v=Ej46y60aDQU)

## Report Summary

View the project report summary here: [Google Drive Report](https://drive.google.com/file/d/1_eGWD0fOQpt73TGBlfGqXONvp4dIPUdO/view?usp=sharing)

## PowerPoint Presentation

View the slides here: [Google Slides Presentation](https://docs.google.com/presentation/d/18yOZ9MwpBW7Y732DDqlDKmsy_NWXhqOx/edit?usp=sharing&ouid=113484112262076516748&rtpof=true&sd=true)

## Features

- **Real-time messaging** via Socket.IO WebSockets
- **REST API support** with polling fallback (1-second intervals)
- **Multi-protocol router** supporting:
  - Socket.IO (WebSocket)
  - Firebase Cloud Messaging
  - UDP Multicast
  - Bluetooth
- **Room-based chat** with user presence
- **Typing indicators**
- **Message history**
- **Responsive UI** with modern design

## Project Structure

```
firefly_frontend/
├── backend/
│   ├── server.js              # Main Express + Socket.IO server
│   ├── package.json           # Backend dependencies
│   ├── router/
│   │   └── messageRouter.js   # Message routing logic
│   └── protocols/
│       ├── firebaseProtocol.js   # Firebase messaging
│       ├── multicastProtocol.js  # UDP multicast
│       └── bluetoothProtocol.js  # Bluetooth messaging
└── frontend/
    ├── index.html             # HTML structure
    ├── style.css              # Styling
    └── app.js                 # Client-side JavaScript
```

## Installation & Setup

### Backend

1. Navigate to the backend directory:
   ```bash
   cd backend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the server:
   ```bash
   npm start
   ```

   The backend will run on **http://localhost:8000**

### Frontend

1. Navigate to the frontend directory:
   ```bash
   cd frontend
   ```

2. Start a simple HTTP server:
   ```bash
   python3 -m http.server 3000
   ```

   The frontend will be available at **http://localhost:3000**

## Usage

1. Open your browser and go to **http://localhost:3000**
2. Enter your username and room name
3. Click "Join Room"
4. Start chatting!

To test with multiple users, open the same URL in multiple browser tabs or windows.

## API Endpoints

The backend provides both WebSocket and REST API endpoints:

### REST API

- `GET /` - Server status
- `GET /api/messages/:room` - Get messages for a room
- `POST /api/messages` - Send a message
  ```json
  {
    "name": "username",
    "text": "message",
    "room": "roomname"
  }
  ```
- `GET /api/users/:room` - Get users in a room
- `GET /api/rooms` - Get all active rooms

### Socket.IO Events

**Client → Server:**
- `enterRoom` - Join a chat room
- `message` - Send a message
- `activity` - Typing indicator

**Server → Client:**
- `message` - Receive a message
- `userList` - Updated list of users in room
- `roomList` - Updated list of active rooms
- `activity` - User typing notification

## Configuration

### Frontend (app.js)

Toggle between Socket.IO and REST API polling:

```javascript
const USE_SOCKET = true;
const POLL_INTERVAL = 1000;
const BACKEND_URL = "http://localhost:8000";
```

### Protocols

The message router supports multiple protocols. By default, it uses Socket.IO, but you can configure it to use:

- **Firebase**: Configure with your Firebase credentials
- **Multicast**: Configure multicast address and port
- **Bluetooth**: Requires native Bluetooth support

## Development

### Running in development mode with auto-reload:

```bash
cd backend
npm run dev  # Uses nodemon
```

### Testing the REST API:

```bash
# Send a message via REST
curl -X POST http://localhost:8000/api/messages \
  -H "Content-Type: application/json" \
  -d '{"name":"TestUser","text":"Hello!","room":"general"}'

# Get messages
curl http://localhost:8000/api/messages/general

# Get active rooms
curl http://localhost:8000/api/rooms
```

## Technologies Used

**Backend:**
- Node.js
- Express.js
- Socket.IO
- CORS
- Firebase Admin SDK (optional)

**Frontend:**
- HTML5
- CSS3 (with gradients and animations)
- Vanilla JavaScript
- Socket.IO Client

## Protocol Router

The message router (`messageRouter.js`) intelligently routes messages through different protocols:

1. **Socket.IO** - Primary real-time delivery
2. **Firebase** - Push notifications (when configured)
3. **Multicast** - Local network broadcasting
4. **Bluetooth** - Peer-to-peer messaging (when available)

Messages are automatically routed through the appropriate protocol based on configuration and availability.

## Ports

- Backend: **8000**
- Frontend: **3000**

## License

MIT

