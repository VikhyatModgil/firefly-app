const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const MessageRouter = require('./router/messageRouter');
const bluetoothService = require('./services/bluetoothService');

const app = express();
const server = http.createServer(app);

// Middleware
app.use(cors());
app.use(express.json());

// Socket.IO setup with CORS
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// Initialize Message Router
const messageRouter = new MessageRouter(io);

// Auto-start Bluetooth server
const bluetoothProtocol = messageRouter.getBluetoothProtocol();
bluetoothProtocol.start().catch(err => {
  console.error('Failed to auto-start Bluetooth server:', err.message);
});

// Store active users and rooms
const UsersState = {
  users: [],
  setUsers: function(newUsersArray) {
    this.users = newUsersArray;
  }
};

function activateUser(id, name, room) {
  const user = { id, name, room };
  UsersState.setUsers([
    ...UsersState.users.filter(user => user.id !== id),
    user
  ]);
  return user;
}

function userLeavesApp(id) {
  UsersState.setUsers(
    UsersState.users.filter(user => user.id !== id)
  );
}

function getUser(id) {
  return UsersState.users.find(user => user.id === id);
}

function getUsersInRoom(room) {
  return UsersState.users.filter(user => user.room === room);
}

function getAllActiveRooms() {
  return Array.from(new Set(UsersState.users.map(user => user.room)));
}

// REST API endpoints for chat functionality
app.get('/', (req, res) => {
  res.json({ message: 'Chat Backend Server is running!' });
});

// GET endpoint to retrieve messages (for polling)
app.get('/api/messages/:room', (req, res) => {
  const { room } = req.params;
  const messages = messageRouter.getMessagesForRoom(room);
  res.json({ messages });
});

// POST endpoint to send messages
app.post('/api/messages', (req, res) => {
  const { name, text, room, forcedProtocol } = req.body;

  if (!name || !text || !room) {
    return res.status(400).json({ error: 'Name, text, and room are required' });
  }

  const messageData = {
    name,
    text,
    time: new Date().toISOString(),
    room
  };

  const protocol = (forcedProtocol === 'auto' || !forcedProtocol) ? 'firebase' : forcedProtocol;
  messageRouter.routeMessage(messageData, protocol);

  res.json({ success: true, message: messageData });
});

// GET endpoint to retrieve active users
app.get('/api/users/:room', (req, res) => {
  const { room } = req.params;
  const users = getUsersInRoom(room);
  res.json({ users });
});

// GET endpoint to retrieve active rooms
app.get('/api/rooms', (req, res) => {
  const rooms = getAllActiveRooms();
  res.json({ rooms });
});

// Bluetooth API endpoints

// GET endpoint to check Bluetooth status
app.get('/api/bluetooth/status', (req, res) => {
  const state = bluetoothService.getBluetoothState();
  const ready = bluetoothService.isBluetoothReady();
  res.json({ state, ready });
});

// POST endpoint to start Bluetooth scanning
app.post('/api/bluetooth/scan', async (req, res) => {
  try {
    const { duration } = req.body;
    const scanDuration = duration || 10000; // Default 10 seconds

    if (!bluetoothService.isBluetoothReady()) {
      return res.status(503).json({
        error: 'Bluetooth is not ready',
        state: bluetoothService.getBluetoothState()
      });
    }

    console.log('Starting Bluetooth scan via API...');
    const devices = await bluetoothService.startScanning(scanDuration);

    res.json({
      success: true,
      devices,
      count: devices.length
    });
  } catch (error) {
    console.error('Bluetooth scan error:', error);
    res.status(500).json({
      error: error.message,
      state: bluetoothService.getBluetoothState()
    });
  }
});

// GET endpoint to retrieve discovered Bluetooth devices
app.get('/api/bluetooth/devices', (req, res) => {
  const devices = bluetoothService.getDevices();
  res.json({
    devices,
    count: devices.length,
    state: bluetoothService.getBluetoothState()
  });
});

// GET endpoint to retrieve a specific Bluetooth device
app.get('/api/bluetooth/devices/:id', (req, res) => {
  const { id } = req.params;
  const device = bluetoothService.getDeviceById(id);

  if (!device) {
    return res.status(404).json({ error: 'Device not found' });
  }

  res.json({ device });
});

app.get('/api/bluetooth/connection-status', (req, res) => {
  try {
    const bluetoothProtocol = messageRouter.getBluetoothProtocol();
    res.json({
      connected: bluetoothProtocol.isConnected,
      selectedDevice: bluetoothProtocol.getSelectedDevice()
    });
  } catch (error) {
    console.error('Error getting Bluetooth connection status:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST endpoint to set the selected Bluetooth device
app.post('/api/bluetooth/select', async (req, res) => {
  try {
    const { deviceId } = req.body;

    if (!deviceId) {
      return res.status(400).json({ error: 'Device ID is required' });
    }

    const device = bluetoothService.getDeviceById(deviceId);

    if (!device) {
      return res.status(404).json({ error: 'Device not found' });
    }

    const bluetoothProtocol = messageRouter.getBluetoothProtocol();

    await bluetoothProtocol.setSelectedDevice(device);

    res.json({
      success: true,
      selectedDevice: device,
      connected: bluetoothProtocol.bleClient.isConnected
    });
  } catch (error) {
    console.error('Error selecting Bluetooth device:', error);
    res.status(500).json({ error: error.message });
  }
});

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log(`User ${socket.id} connected`);

  // User enters a room
  socket.on('enterRoom', async ({ name, room }) => {
    console.log(`User ${name} entering room: ${room}`);

    // Leave previous room
    const prevRoom = getUser(socket.id)?.room;
    if (prevRoom) {
      socket.leave(prevRoom);
    }

    const user = activateUser(socket.id, name, room);
    socket.join(user.room);

    await messageRouter.startListeningToRoom(user.room);

    // Update user list for the room
    io.to(user.room).emit('userList', {
      users: getUsersInRoom(user.room)
    });

    // Update room list for everyone
    io.emit('roomList', {
      rooms: getAllActiveRooms()
    });
  });

  socket.on('message', ({ name, text, forcedProtocol }) => {
    const room = getUser(socket.id)?.room;
    if (room) {
      const messageData = {
        name,
        text,
        time: new Date().toISOString(),
        room
      };

      const protocol = (forcedProtocol === 'auto') ? 'firebase' : forcedProtocol;
      messageRouter.routeMessage(messageData, protocol);
    }
  });

  // User is typing
  socket.on('activity', (name) => {
    const room = getUser(socket.id)?.room;
    if (room) {
      socket.broadcast.to(room).emit('activity', name);
    }
  });

  // User disconnects
  socket.on('disconnect', () => {
    const user = getUser(socket.id);
    userLeavesApp(socket.id);

    if (user) {
      io.to(user.room).emit('userList', {
        users: getUsersInRoom(user.room)
      });

      io.emit('roomList', {
        rooms: getAllActiveRooms()
      });
    }

    console.log(`User ${socket.id} disconnected`);
  });
});

const PORT = process.env.PORT || 8000;

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
