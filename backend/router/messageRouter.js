const FirebaseProtocol = require('../protocols/firebaseProtocol');
const MulticastProtocol = require('../protocols/multicastProtocol');
const BluetoothProtocol = require('../protocols/bluetoothProtocol');

class MessageRouter {
  constructor(io) {
    this.io = io;
    this.messageStore = {};

    this.protocols = {
      firebase: new FirebaseProtocol(),
      multicast: new MulticastProtocol(),
      bluetooth: new BluetoothProtocol()
    };

    this.protocols.firebase.setSocketIO(io);
    this.protocols.firebase.setMessageRouter(this);
    this.protocols.multicast.setMessageRouter(this);
    this.protocols.bluetooth.setMessageRouter(this);

    console.log('Message Router initialized with protocols: Firebase, Multicast, Bluetooth');
  }

  /**
   * Routes a message to the appropriate protocol(s)
   * @param {Object} messageData - The message to route
   * @param {String} primaryProtocol - Primary protocol to use ('socket', 'firebase', 'multicast', 'bluetooth')
   */
  routeMessage(messageData, primaryProtocol = 'firebase') {

    const { room, name, text, time } = messageData;
    const date = new Date();
    messageData.metadata = {messageId: date.getTime()};

    if (!this.messageStore[room]) {
      this.messageStore[room] = [];
    }
    this.messageStore[room].push({ name, text, time });

    if (this.messageStore[room].length > 100) {
      this.messageStore[room].shift();
    }

    console.log(`Routing message from ${name} in room ${room} via ${primaryProtocol}`);
    switch (primaryProtocol) {
      case 'socket':
        this.routeViaSocket(messageData);
        break;
      case 'firebase':
          try{
              const bluetoothProtocol = this.protocols.bluetooth;
              const isBluetoothConnected = bluetoothProtocol && (bluetoothProtocol.isConnected || bluetoothProtocol.bleClient?.isConnected);
              if(isBluetoothConnected){
                  this.routeViaBluetooth(messageData, true);
              }
          }catch (e) {console.error(e)}
        this.routeViaFirebase(messageData);
        break;
      case 'multicast':
        this.routeViaMulticast(messageData);
        break;
      case 'bluetooth':
        this.routeViaBluetooth(messageData);
        try{
            this.routeViaFirebase(messageData);
        }catch (e) {console.error(e)}
        break;
      default:
        this.routeViaSocket(messageData);
    }
  }

  routeViaSocket(messageData, protocolType = 'socket') {
    console.log('Sending message via Socket.IO...', messageData, protocolType);
    const { room } = messageData;
    const messageWithProtocol = { ...messageData, protocol: protocolType };
    console.log(`Message sent via Socket.IO to website with room: ${room}`);
    this.io.to(room).emit('message', messageWithProtocol);
    console.log(`Message sent via Socket.IO to room: ${room}`);
  }

  routeViaFirebase(messageData) {
    this.protocols.firebase.sendMessage(messageData)
      .then(() => {
        console.log('Message sent via Firebase');
        this.routeViaSocket(messageData, 'firebase');
      })
      .catch(err => {
        console.error('Firebase send failed:', err.message);
        this.routeViaSocket(messageData, 'socket');
      });
  }

  routeViaMulticast(messageData) {
      console.log('Sending message via Multicast...');
    this.protocols.multicast.sendMessage(messageData)
      .then(() => {
        console.log('Message sent via Multicast');
      })
      .catch(err => {
        console.error('Multicast send failed:', err.message);
      });
  }

  routeViaBluetooth(messageData, skipSocket = false) {
    this.protocols.bluetooth.sendMessage(messageData)
      .then(() => {
        console.log('Message sent via Bluetooth');
        if(!skipSocket){
            this.routeViaSocket(messageData, 'bluetooth');
        }
      })
      .catch(err => {
        console.error('Bluetooth send failed:', err.message);
        if(!skipSocket){
            this.routeViaSocket(messageData, 'socket');
        }
      });
  }

  broadcastToAllProtocols(messageData) {
    this.routeViaSocket(messageData);
    this.routeViaFirebase(messageData);
    this.routeViaMulticast(messageData);
    this.routeViaBluetooth(messageData);
  }

  async getMessagesForRoom(room) {
    if (this.messageStore[room] && this.messageStore[room].length > 0) {
      return this.messageStore[room];
    }

    try {
      const messages = await this.protocols.firebase.getMessages(room);
      this.messageStore[room] = messages;
      return messages;
    } catch (error) {
      console.error('Error fetching messages from Firebase:', error.message);
      return [];
    }
  }

  async startListeningToRoom(room) {
    try {
      await this.protocols.firebase.startListening(room);
    } catch (error) {
      console.error(`Failed to start Firebase listener for room ${room}:`, error.message);
    }
  }

  stopListeningToRoom(room) {
    try {
      this.protocols.firebase.stopListening(room);
      console.log(`Stopped Firebase listener for room: ${room}`);
    } catch (error) {
      console.error(`Failed to stop Firebase listener for room ${room}:`, error.message);
    }
  }

  getBluetoothProtocol() {
    return this.protocols.bluetooth;
  }
}

module.exports = MessageRouter;
