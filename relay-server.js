// Simple WebSocket relay server for Figma Phone Remote
// Deploy this to a service like Glitch, Heroku, or Railway

const express = require('express');
const { WebSocketServer } = require('ws');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Serve the phone interface
app.use(express.static(path.join(__dirname)));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'phone-remote.html'));
});

const server = app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

// WebSocket server
const wss = new WebSocketServer({ server });

// Store active connections by code
const connections = new Map();

wss.on('connection', (ws) => {
  console.log('New WebSocket connection');
  
  let clientCode = null;
  let clientRole = null;
  
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message.toString());
      
      switch (data.type) {
        case 'register':
          clientCode = data.code;
          clientRole = data.role;
          
          if (!connections.has(clientCode)) {
            connections.set(clientCode, { figma: null, phone: null });
          }
          
          const room = connections.get(clientCode);
          
          if (clientRole === 'figma') {
            room.figma = ws;
            console.log(`Figma client registered with code: ${clientCode}`);
            
            // Notify phone if already connected
            if (room.phone) {
              room.phone.send(JSON.stringify({ type: 'connected' }));
              room.figma.send(JSON.stringify({ type: 'phone-connected' }));
            }
          } else if (clientRole === 'phone') {
            room.phone = ws;
            console.log(`Phone client registered with code: ${clientCode}`);
            
            // Check if Figma is connected
            if (room.figma) {
              ws.send(JSON.stringify({ type: 'connected' }));
              room.figma.send(JSON.stringify({ type: 'phone-connected' }));
            } else {
              ws.send(JSON.stringify({ 
                type: 'error', 
                message: 'Figma plugin not found with this code' 
              }));
            }
          }
          break;
          
        case 'command':
          // Forward command from phone to Figma
          if (data.code && connections.has(data.code)) {
            const room = connections.get(data.code);
            if (room.figma) {
              room.figma.send(JSON.stringify({
                type: 'command',
                command: data.command
              }));
            }
          }
          break;
          
        case 'to-phone':
          // Forward message from Figma to phone
          if (data.code && connections.has(data.code)) {
            const room = connections.get(data.code);
            if (room.phone) {
              room.phone.send(JSON.stringify(data.message));
            }
          }
          break;
          
        case 'request-frame':
          // Forward frame request from phone to Figma
          if (clientCode && connections.has(clientCode)) {
            const room = connections.get(clientCode);
            if (room.figma) {
              room.figma.send(JSON.stringify({
                type: 'command',
                command: { type: 'capture-frame' }
              }));
            }
          }
          break;
      }
    } catch (error) {
      console.error('Error processing message:', error);
    }
  });
  
  ws.on('close', () => {
    console.log('Client disconnected');
    
    if (clientCode && connections.has(clientCode)) {
      const room = connections.get(clientCode);
      
      if (clientRole === 'figma' && room.figma === ws) {
        room.figma = null;
        if (room.phone) {
          room.phone.send(JSON.stringify({ type: 'phone-disconnected' }));
        }
      } else if (clientRole === 'phone' && room.phone === ws) {
        room.phone = null;
        if (room.figma) {
          room.figma.send(JSON.stringify({ type: 'phone-disconnected' }));
        }
      }
      
      // Clean up if both disconnected
      if (!room.figma && !room.phone) {
        connections.delete(clientCode);
      }
    }
  });
});

console.log('WebSocket relay server started');
