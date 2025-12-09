const BACKEND_URL = "http://localhost:8000";
const USE_SOCKET = true;
const POLL_INTERVAL = 1000;

const msgInput = document.querySelector("#message");
const nameInput = document.querySelector("#name");
const chatRoom = document.querySelector("#room");
const roomList = document.querySelector(".room-list");
const chatDisplay = document.querySelector(".chat-display");

let socket = null;
let pollTimer = null;
let lastMessageTime = null;
let currentRoom = null;
let selectedTransport = 'auto';
let selectedBluetoothDevice = null;
let bluetoothDevices = [];
let isScanning = false;
const displayedMessages = new Set();

function initializeConnection() {
  if (USE_SOCKET) {
    initializeSocket();
  } else {
    console.log("Using polling mode - messages will be fetched every", POLL_INTERVAL, "ms");
  }
}

function initializeSocket() {
  socket = io(BACKEND_URL);

  socket.on("connect", () => {
    console.log("Connected to server via Socket.IO");
  });

  socket.on("message", (data) => {
    displayMessage(data);
  });

  socket.on("userList", ({ users }) => {
    showUsers(users);
  });

  socket.on("roomList", ({ rooms }) => {
    showRooms(rooms);
  });

  socket.on("disconnect", () => {
    console.log("Disconnected from server");
  });
}

function startPolling() {
  if (!currentRoom) return;

  // Poll for new messages
  pollTimer = setInterval(async () => {
    try {
      // Fetch messages
      const messagesResponse = await fetch(`${BACKEND_URL}/api/messages/${currentRoom}`);
      const { messages } = await messagesResponse.json();

      // Display new messages
      messages.forEach(msg => {
        const msgTime = new Date(msg.time).getTime();
        if (!lastMessageTime || msgTime > lastMessageTime) {
          displayMessage(msg);
          lastMessageTime = msgTime;
        }
      });

      // Fetch users in room
      const usersResponse = await fetch(`${BACKEND_URL}/api/users/${currentRoom}`);
      const { users } = await usersResponse.json();
      showUsers(users);

      // Fetch active rooms
      const roomsResponse = await fetch(`${BACKEND_URL}/api/rooms`);
      const { rooms } = await roomsResponse.json();
      showRooms(rooms);

    } catch (error) {
      console.error("Polling error:", error);
    }
  }, POLL_INTERVAL);
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function sendMessage(e) {
  e.preventDefault();

  if (!nameInput.value || !msgInput.value || !chatRoom.value) {
    alert("Please enter your name, select a room, and type a message");
    return;
  }

  // Removed Bluetooth device check - input is always enabled

  const messageData = {
    name: nameInput.value,
    text: msgInput.value,
    room: chatRoom.value,
    forcedProtocol: selectedTransport
  };

  if (USE_SOCKET && socket) {
    socket.emit("message", {
      name: messageData.name,
      text: messageData.text,
      forcedProtocol: selectedTransport
    });
  } else {
    fetch(`${BACKEND_URL}/api/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(messageData)
    })
      .then(response => response.json())
      .then(data => {
        console.log("Message sent:", data);
      })
      .catch(error => {
        console.error("Error sending message:", error);
      });
  }

  msgInput.value = "";
  msgInput.focus();
}

function enterRoom(e) {
  e.preventDefault();

  if (!nameInput.value || !chatRoom.value) {
    alert("Please enter your name and a room name");
    return;
  }

  currentRoom = chatRoom.value;
  lastMessageTime = new Date().getTime();
  displayedMessages.clear();

  if (USE_SOCKET && socket) {
    socket.emit("enterRoom", {
      name: nameInput.value,
      room: chatRoom.value
    });
  } else {
    displayMessage({
      name: "Admin",
      text: `Welcome to ${chatRoom.value}! (Polling mode)`,
      time: new Date().toISOString()
    });
    startPolling();
  }

  chatRoom.disabled = true;
  nameInput.disabled = true;
}

function displayMessage(data) {
  const { name, text, time, protocol } = data;

  const messageKey = `${name}:${text}:${time}`;
  if (displayedMessages.has(messageKey)) {
    return;
  }

  displayedMessages.add(messageKey);
  if (displayedMessages.size > 500) {
    const firstKey = displayedMessages.values().next().value;
    displayedMessages.delete(firstKey);
  }

  const options = {
    hour: "2-digit",
    minute: "2-digit"
  };
  const formattedTimeString = new Date(time).toLocaleTimeString("en-US", options);

  const li = document.createElement("li");
  li.className = "post";

  if (name === nameInput.value) {
    li.className = "post post--right";
  } else if (name !== "Admin") {
    li.className = "post post--left";
  }

  const protocolIcon = getProtocolIcon(protocol);

  if (name !== "Admin") {
    li.innerHTML = `
      <div class="post__header">
        <span class="post__header--name">
          ${protocolIcon ? `<i class="material-icons protocol-icon">${protocolIcon}</i>` : ''}${name}
        </span>
        <span class="post__header--time">${formattedTimeString}</span>
      </div>
      <div class="post__text">${text}</div>
    `;
  } else {
    li.innerHTML = `<div class="post__text">${text}</div>`;
  }

  chatDisplay.appendChild(li);
  chatDisplay.scrollTop = chatDisplay.scrollHeight;
}

function getProtocolIcon(protocol) {
  if (!protocol) return null;

  const iconMap = {
    'socket': 'wifi',
    'firebase': 'cloud',
    'multicast': 'settings_input_antenna',
    'bluetooth': 'bluetooth'
  };

  return iconMap[protocol] || null;
}

function showUsers(users) {
}

function showRooms(rooms) {
  roomList.textContent = "";
  if (rooms && rooms.length > 0) {
    roomList.innerHTML = "<em>Active Rooms:</em> ";
    rooms.forEach((room, i) => {
      roomList.textContent += room;
      if (i !== rooms.length - 1) {
        roomList.textContent += ", ";
      }
    });
  }
}

async function scanForBluetoothDevices() {
  if (isScanning) {
    console.log('Scan already in progress');
    return;
  }

  isScanning = true;
  const select = document.querySelector("#bluetoothDeviceSelect");
  const header = document.querySelector(".bluetooth-selector-header span");
  const rescanBtn = document.querySelector("#bluetoothRescan");

  // Show scanning status
  select.disabled = true;
  rescanBtn.disabled = true;
  select.innerHTML = '<option value="">Scanning for devices...</option>';
  header.textContent = 'Scanning for Bluetooth Devices...';

  try {
    console.log('Starting Bluetooth scan...');
    const response = await fetch(`${BACKEND_URL}/api/bluetooth/scan`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ duration: 10000 }) // Scan for 10 seconds
    });

    const data = await response.json();

    if (response.ok && data.success) {
      bluetoothDevices = data.devices;
      console.log(`Found ${bluetoothDevices.length} Bluetooth devices`);
      populateBluetoothDevices();
      header.textContent = `Found ${bluetoothDevices.length} Device(s)`;
    } else {
      console.error('Bluetooth scan failed:', data.error);
      select.innerHTML = '<option value="">Scan failed - ' + (data.error || 'Unknown error') + '</option>';
      header.textContent = 'Scan Failed';

      // Show error message
      setTimeout(() => {
        alert(`Bluetooth scan failed: ${data.error || 'Unknown error'}\n\nMake sure Bluetooth is enabled on your system.`);
      }, 100);
    }
  } catch (error) {
    console.error('Error scanning for Bluetooth devices:', error);
    select.innerHTML = '<option value="">Error scanning - Check backend</option>';
    header.textContent = 'Error Scanning';

    setTimeout(() => {
      alert('Failed to connect to backend for Bluetooth scan.\n\nMake sure the backend server is running.');
    }, 100);
  } finally {
    isScanning = false;
    select.disabled = false;
    rescanBtn.disabled = false;
  }
}

function populateBluetoothDevices() {
  const select = document.querySelector("#bluetoothDeviceSelect");

  // Clear existing options
  select.innerHTML = '<option value="">-- Select a device --</option>';

  if (bluetoothDevices.length === 0) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "No devices found - Click to rescan";
    select.appendChild(option);
    return;
  }

  // Devices are already sorted by RSSI from backend
  bluetoothDevices.forEach(device => {
    const option = document.createElement("option");
    option.value = device.id;
    const deviceName = device.name || 'Unknown Device';
    option.textContent = `${deviceName} (${device.id})`;
    select.appendChild(option);
  });
}

function toggleBluetoothSelector(show) {
  const selector = document.querySelector("#bluetoothSelector");
  const messageInput = document.querySelector("#message");
  const header = document.querySelector(".bluetooth-selector-header span");

  if (show) {
    selector.style.display = "block";
    messageInput.placeholder = "Select a Bluetooth device...";
    selectedBluetoothDevice = null;
    header.textContent = "Select Bluetooth Device";

    // Start scanning for devices
    scanForBluetoothDevices();
  } else {
    selector.style.display = "none";
    messageInput.placeholder = "Type your message...";
    selectedBluetoothDevice = null;
    bluetoothDevices = [];
  }
}

async function handleBluetoothDeviceSelection(e) {
  const deviceId = e.target.value;
  const messageInput = document.querySelector("#message");

  if (deviceId) {
    selectedBluetoothDevice = bluetoothDevices.find(d => d.id === deviceId);
    if (selectedBluetoothDevice) {
      const deviceName = selectedBluetoothDevice.name || 'Unknown Device';
      messageInput.placeholder = `Connecting to ${deviceName}...`;
      console.log("Selected Bluetooth device:", selectedBluetoothDevice);

      // Call backend API to update the selected device
      try {
        const response = await fetch(`${BACKEND_URL}/api/bluetooth/select`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ deviceId: deviceId })
        });

        const data = await response.json();

        if (response.ok && data.success && data.connected) {
          console.log('Backend updated with selected device:', data.selectedDevice);
          messageInput.placeholder = `Connected to ${deviceName}`;
          showNotification(`Successfully connected to ${deviceName}`, 'success');
        } else {
          console.error('Failed to update backend with selected device:', data.error);
          messageInput.placeholder = "Connection failed - Select a device to try again";
          showNotification(data.error || 'BLE server not connected', 'error');
          selectedBluetoothDevice = null;
        }
      } catch (error) {
        console.error('Error calling backend API:', error);
        messageInput.placeholder = "Connection error - Select a device to try again";
        showNotification('Failed to connect to BLE server', 'error');
        selectedBluetoothDevice = null;
      }
    } else {
      // Device not found, might be "rescan" option
      selectedBluetoothDevice = null;
      messageInput.placeholder = "Select a Bluetooth device...";

      // Trigger rescan
      scanForBluetoothDevices();
    }
  } else {
    selectedBluetoothDevice = null;
    messageInput.placeholder = "Select a Bluetooth device...";
  }
}

function showNotification(message, type = 'info') {
  const notification = document.createElement('div');
  notification.className = `notification notification-${type}`;
  notification.textContent = message;
  notification.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    padding: 15px 20px;
    background: ${type === 'success' ? '#4CAF50' : type === 'error' ? '#f44336' : '#2196F3'};
    color: white;
    border-radius: 4px;
    box-shadow: 0 2px 5px rgba(0,0,0,0.2);
    z-index: 1000;
    animation: slideIn 0.3s ease;
  `;

  document.body.appendChild(notification);

  setTimeout(() => {
    notification.style.animation = 'slideOut 0.3s ease';
    setTimeout(() => notification.remove(), 300);
  }, 3000);
}

document.querySelector(".form-msg").addEventListener("submit", sendMessage);
document.querySelector(".form-join").addEventListener("submit", enterRoom);

document.querySelectorAll(".transport-btn").forEach(btn => {
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    document.querySelectorAll(".transport-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    selectedTransport = btn.dataset.protocol;
    console.log("Transport selected:", selectedTransport);

    // Show/hide Bluetooth selector based on selected transport
    if (selectedTransport === 'bluetooth') {
      toggleBluetoothSelector(true);
    } else {
      toggleBluetoothSelector(false);
    }
  });
});

document.querySelector("#bluetoothDeviceSelect").addEventListener("change", handleBluetoothDeviceSelection);

// Rescan button event listener
document.querySelector("#bluetoothRescan").addEventListener("click", () => {
  console.log('Rescan button clicked');
  scanForBluetoothDevices();
});

// Removed input disabling logic - input is always enabled

initializeConnection();

window.addEventListener("beforeunload", () => {
  if (USE_SOCKET && socket) {
    socket.disconnect();
  } else {
    stopPolling();
  }
});
