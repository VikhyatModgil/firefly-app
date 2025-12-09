const dgram = require('dgram');
const os = require('os');

class MulticastProtocol {
  constructor() {
    this.multicastAddress = '239.255.255.250';
    this.port = 5000;
    this.socket = null;
    this.messageRouter = null;
    this.serverId = `multicast_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    this.interfaces = this.getNetworkInterfaces();
    this.configure({});
  }

  getNetworkInterfaces() {
    const interfaces = os.networkInterfaces();
    const validInterfaces = [];

    Object.keys(interfaces).forEach(name => {
      interfaces[name].forEach(iface => {
        if (iface.family === 'IPv4' && !iface.internal) {
          validInterfaces.push(iface.address);
        }
      });
    });

    console.log(`Multicast interfaces: ${validInterfaces.join(', ')}`);
    return validInterfaces;
  }

  setMessageRouter(messageRouter) {
    this.messageRouter = messageRouter;
  }

  configure(config = {}) {
    if (config.multicastAddress) this.multicastAddress = config.multicastAddress;
    if (config.port) this.port = config.port;

    this.socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });

    this.socket.on('error', (err) => {
      console.error('Multicast error:', err);
    });

    this.socket.bind({ port: this.port, address: '0.0.0.0', exclusive: false }, () => {
      this.socket.setBroadcast(true);
      this.socket.setMulticastTTL(255);
      this.socket.setMulticastLoopback(true);

      this.interfaces.forEach(iface => {
        try {
          this.socket.addMembership(this.multicastAddress, iface);
        } catch (err) {
          console.error(`Failed to join multicast on ${iface}`);
        }
      });

      console.log(`Multicast ready: ${this.multicastAddress}:${this.port}`);
      this.startListening();
    });
  }

  startListening() {
    this.socket.on('message', (msg, rinfo) => {
      try {
        const messageData = JSON.parse(msg.toString());
        if (this.messageRouter) {
          const { serverId, ...message } = messageData;
          this.messageRouter.routeViaSocket(message, 'multicast');
        }
      } catch (error) {
        console.error('Error parsing multicast message:', error);
      }
    });
  }

  async sendMessage(messageData) {
    if (!this.socket) {
      throw new Error('Multicast socket not initialized');
    }

    const dataWithServerId = { ...messageData, serverId: this.serverId };
    const buffer = Buffer.from(JSON.stringify(dataWithServerId));

    const sendPromises = this.interfaces.map(iface => {
      return new Promise((resolve, reject) => {
        this.socket.setMulticastInterface(iface);
        this.socket.send(buffer, 0, buffer.length, this.port, this.multicastAddress, (err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    });

    await Promise.all(sendPromises);
    return { success: true };
  }

  close() {
    if (this.socket) {
      this.socket.close();
    }
  }
}

module.exports = MulticastProtocol;
