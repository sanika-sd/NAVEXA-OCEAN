/**
 * NAVEXA OCEAN — Node.js Backend Server
 * ======================================
 * Production-ready REST API backend for the NAVEXA OCEAN platform.
 *
 * QUICK START:
 *   npm install express cors helmet express-rate-limit uuid
 *   node server.js
 *
 * Then open: http://localhost:3000
 *
 * For production, replace the in-memory store with PostgreSQL or MongoDB.
 * Recommended: Supabase (PostgreSQL) or MongoDB Atlas for easy cloud hosting.
 */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'navexaocean-secret-change-in-production';

// ═══════════════════════════════════════════════════════════
// MIDDLEWARE
// ═══════════════════════════════════════════════════════════

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({
  origin: process.env.ALLOWED_ORIGIN || '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '10kb' }));
app.use(express.static('.'));

// Rate limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 200,
  message: { error: 'Too many requests, please try again later.' }
});
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Too many auth attempts, please try again later.' }
});

app.use('/api/', apiLimiter);
app.use('/api/v1/auth/', authLimiter);

// ═══════════════════════════════════════════════════════════
// IN-MEMORY DATABASE (Replace with PostgreSQL/MongoDB for production)
// ═══════════════════════════════════════════════════════════

const DB = {
  users: [
    {
      id: 'usr_001',
      name: 'James Smith',
      email: 'james@example.com',
      password: 'password123', // In production: use bcrypt hashing
      company: 'Global Trade Co.',
      role: 'importer',
      avatar: 'JS',
      joined: '2026-01-15',
      plan: 'free'
    }
  ],

  bookings: [
    {
      id: 'NXCN-2026-0841',
      userId: 'usr_001',
      origin: 'Shanghai, China',
      dest: 'Rotterdam, Netherlands',
      carrier: 'COSCO Shipping',
      containerType: '40HC',
      price: 1840,
      status: 'in_transit',
      escrow: 'held',
      created: '2026-02-28',
      eta: '2026-03-28',
      vessel: 'COSCO STAR',
      container: 'CSMA6312819',
      progress: 62
    },
    {
      id: 'NXCN-2026-0739',
      userId: 'usr_001',
      origin: 'Ningbo, China',
      dest: 'Hamburg, Germany',
      carrier: 'Evergreen Marine',
      containerType: '20GP',
      price: 1320,
      status: 'confirmed',
      escrow: 'held',
      created: '2026-03-01',
      eta: '2026-04-05',
      vessel: 'EVER GIVEN II',
      container: 'EMCU7891234',
      progress: 10
    }
  ],

  carriers: [
    { id: 'car_001', name: 'COSCO Shipping', scac: 'COSU', vessels: 400, rating: 4.8, featured: true },
    { id: 'car_002', name: 'Evergreen Marine', scac: 'EGLV', vessels: 200, rating: 4.6, featured: false },
    { id: 'car_003', name: 'MSC Mediterranean', scac: 'MSCU', vessels: 700, rating: 4.7, featured: true },
    { id: 'car_004', name: 'Yang Ming', scac: 'YMLU', vessels: 100, rating: 4.4, featured: false },
    { id: 'car_005', name: 'Hapag-Lloyd', scac: 'HLCU', vessels: 250, rating: 4.9, featured: false },
    { id: 'car_006', name: 'CMA CGM', scac: 'CMDU', vessels: 560, rating: 4.7, featured: false },
    { id: 'car_007', name: 'ONE Line', scac: 'ONEY', vessels: 230, rating: 4.5, featured: false }
  ],

  documents: [],
  enquiries: [],
  sessions: new Map()
};

// ═══════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════

const PORT_DATA = {
  'CNSHA': { name: 'Shanghai', country: 'China', region: 'Asia' },
  'SGSIN': { name: 'Singapore', country: 'Singapore', region: 'Asia' },
  'CNNBO': { name: 'Ningbo', country: 'China', region: 'Asia' },
  'HKHKG': { name: 'Hong Kong', country: 'Hong Kong', region: 'Asia' },
  'KRPUS': { name: 'Busan', country: 'South Korea', region: 'Asia' },
  'JPYOK': { name: 'Yokohama', country: 'Japan', region: 'Asia' },
  'INMAA': { name: 'Mumbai', country: 'India', region: 'SouthAsia' },
  'AEDXB': { name: 'Dubai', country: 'UAE', region: 'MiddleEast' },
  'USNYC': { name: 'New York', country: 'USA', region: 'Americas' },
  'USLAX': { name: 'Los Angeles', country: 'USA', region: 'Americas' },
  'NLRTM': { name: 'Rotterdam', country: 'Netherlands', region: 'Europe' },
  'DEHAM': { name: 'Hamburg', country: 'Germany', region: 'Europe' },
  'GBFXT': { name: 'Felixstowe', country: 'UK', region: 'Europe' },
  'BEANR': { name: 'Antwerp', country: 'Belgium', region: 'Europe' },
  'AESHR': { name: 'Sharjah', country: 'UAE', region: 'MiddleEast' },
  'AUMEL': { name: 'Melbourne', country: 'Australia', region: 'Oceania' },
  'BRSSZ': { name: 'Santos', country: 'Brazil', region: 'Americas' },
  'ZADUR': { name: 'Durban', country: 'South Africa', region: 'Africa' }
};

const CONTAINER_MULTIPLIERS = {
  '20GP': 1.0, '40GP': 1.7, '40HC': 1.85, '45HC': 2.0, '20RF': 1.8, '40RF': 2.4
};

const BASE_RATES = {
  'Asia-Europe': 1600,
  'Asia-Americas': 2200,
  'Asia-MiddleEast': 700,
  'Asia-Oceania': 1400,
  'Asia-Africa': 1200,
  'Asia-SouthAsia': 600,
  'Europe-Americas': 1800,
  'Europe-MiddleEast': 900,
  'MiddleEast-Americas': 2100,
  'Americas-Africa': 1700,
  'default': 1400
};

const TRANSIT_DAYS = {
  'Asia-Europe': 28, 'Asia-Americas': 18, 'Asia-MiddleEast': 14,
  'Asia-Oceania': 16, 'Asia-Africa': 24, 'Europe-Americas': 14, 'default': 20
};

function getRouteRate(originRegion, destRegion) {
  const key = [originRegion, destRegion].sort().join('-');
  return BASE_RATES[key] || BASE_RATES['default'];
}

function getTransitDays(originRegion, destRegion) {
  const key = [originRegion, destRegion].sort().join('-');
  return TRANSIT_DAYS[key] || TRANSIT_DAYS['default'];
}

function generateRates(origin, dest, containerType, date) {
  const originData = PORT_DATA[origin] || { name: origin, region: 'Asia' };
  const destData = PORT_DATA[dest] || { name: dest, region: 'Europe' };
  const baseRate = getRouteRate(originData.region, destData.region);
  const multiplier = CONTAINER_MULTIPLIERS[containerType] || 1.0;
  const transitBase = getTransitDays(originData.region, destData.region);

  return DB.carriers.map(carrier => {
    const variance = 0.75 + Math.random() * 0.5;
    const price = Math.round(baseRate * multiplier * variance / 10) * 10;
    const transitDays = transitBase + Math.floor(Math.random() * 10 - 5);
    const available = Math.floor(Math.random() * 20) + 1;
    const transhipments = Math.random() > 0.6 ? 0 : 1;

    return {
      carrierId: carrier.id,
      carrierName: carrier.name,
      carrierScac: carrier.scac,
      rating: carrier.rating,
      featured: carrier.featured,
      price,
      transitDays: Math.max(7, transitDays),
      availableUnits: available,
      isLowStock: available <= 3,
      transhipments,
      serviceType: transhipments === 0 ? 'Direct Service' : '1 Transhipment',
      originPort: `${originData.name} Port`,
      destPort: `${destData.name} Terminal`,
      commission: Math.round(price * 0.03),
      totalPrice: price + Math.round(price * 0.03),
      containerType,
      estimatedDeparture: date || new Date(Date.now() + 7*24*60*60*1000).toISOString().split('T')[0]
    };
  });
}

// Simple session auth (use JWT in production)
function requireAuth(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token || !DB.sessions.has(token)) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  req.userId = DB.sessions.get(token);
  req.user = DB.users.find(u => u.id === req.userId);
  next();
}

function createSession(userId) {
  const token = uuidv4();
  DB.sessions.set(token, userId);
  return token;
}

// ═══════════════════════════════════════════════════════════
// ROUTES — HEALTH
// ═══════════════════════════════════════════════════════════

app.get('/api/v1/health', (req, res) => {
  res.json({
    status: 'operational',
    version: '1.0.0',
    platform: 'NAVEXA OCEAN',
    carriers: DB.carriers.length,
    timestamp: new Date().toISOString()
  });
});

// ═══════════════════════════════════════════════════════════
// ROUTES — AUTH
// ═══════════════════════════════════════════════════════════

// POST /api/v1/auth/register
app.post('/api/v1/auth/register', (req, res) => {
  const { name, email, password, company, role } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required.' });
  }
  if (!email.includes('@')) {
    return res.status(400).json({ error: 'Invalid email address.' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }
  if (DB.users.find(u => u.email.toLowerCase() === email.toLowerCase())) {
    return res.status(409).json({ error: 'Email already registered. Please sign in.' });
  }

  const initials = name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);
  const user = {
    id: `usr_${uuidv4().slice(0,8)}`,
    name, email, password, // TODO: hash with bcrypt in production
    company: company || '',
    role: role || 'importer',
    avatar: initials,
    joined: new Date().toISOString().split('T')[0],
    plan: 'free'
  };
  DB.users.push(user);

  const token = createSession(user.id);
  const { password: _, ...safe } = user;

  res.status(201).json({ success: true, user: safe, token });
});

// POST /api/v1/auth/login
app.post('/api/v1/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const user = DB.users.find(u =>
    u.email.toLowerCase() === email.toLowerCase() && u.password === password
  );
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const token = createSession(user.id);
  const { password: _, ...safe } = user;
  res.json({ success: true, user: safe, token });
});

// POST /api/v1/auth/logout
app.post('/api/v1/auth/logout', requireAuth, (req, res) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  DB.sessions.delete(token);
  res.json({ success: true });
});

// GET /api/v1/auth/me
app.get('/api/v1/auth/me', requireAuth, (req, res) => {
  const { password: _, ...safe } = req.user;
  res.json({ success: true, user: safe });
});

// ═══════════════════════════════════════════════════════════
// ROUTES — SEARCH & RATES
// ═══════════════════════════════════════════════════════════

// GET /api/v1/rates?origin=CNSHA&dest=NLRTM&type=40HC&date=2026-03-25
app.get('/api/v1/rates', (req, res) => {
  const { origin, dest, type, date } = req.query;

  if (!origin || !dest) {
    return res.status(400).json({ error: 'Origin and destination port codes are required.' });
  }
  if (origin === dest) {
    return res.status(400).json({ error: 'Origin and destination cannot be the same.' });
  }

  const containerType = type || '40GP';
  const originData = PORT_DATA[origin] || { name: origin, region: 'default' };
  const destData = PORT_DATA[dest] || { name: dest, region: 'default' };

  const results = generateRates(origin, dest, containerType, date);

  res.json({
    success: true,
    route: `${originData.name} → ${destData.name}`,
    origin: originData,
    destination: destData,
    containerType,
    results: results.sort((a, b) => a.price - b.price),
    count: results.length,
    searchedAt: new Date().toISOString()
  });
});

// GET /api/v1/ports — list all available ports
app.get('/api/v1/ports', (req, res) => {
  const ports = Object.entries(PORT_DATA).map(([code, data]) => ({ code, ...data }));
  res.json({ success: true, ports });
});

// GET /api/v1/carriers — list all carriers
app.get('/api/v1/carriers', (req, res) => {
  res.json({ success: true, carriers: DB.carriers });
});

// ═══════════════════════════════════════════════════════════
// ROUTES — BOOKINGS
// ═══════════════════════════════════════════════════════════

// POST /api/v1/bookings — create a booking
app.post('/api/v1/bookings', requireAuth, (req, res) => {
  const { origin, dest, carrier, containerType, price, transitDays, cargo, shipper, consignee, hsCode, paymentMethod } = req.body;

  if (!origin || !dest || !carrier || !price) {
    return res.status(400).json({ error: 'Missing required booking fields.' });
  }

  const eta = new Date();
  eta.setDate(eta.getDate() + (transitDays || 28));

  const containerPrefixes = ['CSMA', 'EMCU', 'MSCU', 'YMLU', 'HLCU', 'CMDU'];
  const containerNum = containerPrefixes[Math.floor(Math.random() * containerPrefixes.length)]
    + Math.floor(1000000 + Math.random() * 9000000);

  const booking = {
    id: `NXCN-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`,
    userId: req.userId,
    origin, dest, carrier, containerType: containerType || '40GP',
    price: Number(price),
    commission: Math.round(Number(price) * 0.03),
    totalPaid: Math.round(Number(price) * 1.03),
    status: 'confirmed',
    escrow: 'held',
    created: new Date().toISOString().split('T')[0],
    eta: eta.toISOString().split('T')[0],
    vessel: 'TBD',
    container: containerNum,
    progress: 5,
    cargo: cargo || '',
    shipper: shipper || '',
    consignee: consignee || '',
    hsCode: hsCode || '',
    paymentMethod: paymentMethod || 'escrow',
    milestones: [
      { label: 'Booking Confirmed', done: true },
      { label: 'Container Pickup Scheduled', done: false, active: true },
      { label: 'Vessel Loading', done: false },
      { label: `Departed ${origin.split(',')[0]}`, done: false },
      { label: `Arriving ${dest.split(',')[0]}`, done: false },
      { label: 'Final Delivery', done: false }
    ]
  };

  DB.bookings.push(booking);

  // Auto-generate documents
  DB.documents.push(
    { id: uuidv4(), bookingId: booking.id, type: 'Bill of Lading', date: booking.created, status: 'draft' },
    { id: uuidv4(), bookingId: booking.id, type: 'Commercial Invoice', date: booking.created, status: 'draft' }
  );

  res.status(201).json({ success: true, booking });
});

// GET /api/v1/bookings — get user's bookings
app.get('/api/v1/bookings', requireAuth, (req, res) => {
  const bookings = DB.bookings.filter(b => b.userId === req.userId);
  res.json({ success: true, bookings, count: bookings.length });
});

// GET /api/v1/bookings/:id — get specific booking
app.get('/api/v1/bookings/:id', requireAuth, (req, res) => {
  const booking = DB.bookings.find(b => b.id === req.params.id && b.userId === req.userId);
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  res.json({ success: true, booking });
});

// ═══════════════════════════════════════════════════════════
// ROUTES — TRACKING
// ═══════════════════════════════════════════════════════════

// GET /api/v1/track/:query — track by booking ID or container number
app.get('/api/v1/track/:query', (req, res) => {
  const { query } = req.params;
  const booking = DB.bookings.find(b =>
    b.id === query || b.container === query || b.vessel === query
  );

  if (!booking) {
    return res.status(404).json({ error: 'No shipment found with that ID or container number.' });
  }

  res.json({
    success: true,
    tracking: {
      bookingId: booking.id,
      container: booking.container,
      vessel: booking.vessel,
      route: `${booking.origin} → ${booking.dest}`,
      status: booking.status,
      progress: booking.progress,
      eta: booking.eta,
      milestones: booking.milestones,
      lastUpdated: new Date().toISOString()
    }
  });
});

// ═══════════════════════════════════════════════════════════
// ROUTES — ESCROW
// ═══════════════════════════════════════════════════════════

// GET /api/v1/escrow/:bookingId — get escrow status
app.get('/api/v1/escrow/:bookingId', requireAuth, (req, res) => {
  const booking = DB.bookings.find(b => b.id === req.params.bookingId && b.userId === req.userId);
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });

  res.json({
    success: true,
    escrow: {
      bookingId: booking.id,
      amount: booking.price,
      commission: booking.commission || Math.round(booking.price * 0.03),
      total: booking.totalPaid || booking.price,
      status: booking.escrow,
      heldSince: booking.created,
      estimatedRelease: booking.eta,
      currency: 'USD'
    }
  });
});

// POST /api/v1/escrow/:bookingId/release — release escrow (on delivery)
app.post('/api/v1/escrow/:bookingId/release', requireAuth, (req, res) => {
  const booking = DB.bookings.find(b => b.id === req.params.bookingId && b.userId === req.userId);
  if (!booking) return res.status(404).json({ error: 'Booking not found.' });
  if (booking.status !== 'delivered') return res.status(400).json({ error: 'Delivery must be confirmed before releasing escrow.' });

  booking.escrow = 'released';
  res.json({ success: true, message: 'Escrow released to carrier successfully.' });
});

// ═══════════════════════════════════════════════════════════
// ROUTES — DOCUMENTS
// ═══════════════════════════════════════════════════════════

// GET /api/v1/documents — get user's documents
app.get('/api/v1/documents', requireAuth, (req, res) => {
  const userBookingIds = DB.bookings.filter(b => b.userId === req.userId).map(b => b.id);
  const documents = DB.documents.filter(d => userBookingIds.includes(d.bookingId));
  res.json({ success: true, documents, count: documents.length });
});

// GET /api/v1/documents/:id — download a document
app.get('/api/v1/documents/:id', requireAuth, (req, res) => {
  const doc = DB.documents.find(d => d.id === req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found.' });
  // In production: generate actual PDF and stream it
  res.json({ success: true, document: doc, downloadUrl: `/docs/${doc.id}.pdf` });
});

// ═══════════════════════════════════════════════════════════
// ROUTES — ENQUIRIES
// ═══════════════════════════════════════════════════════════

// POST /api/v1/enquiries — submit carrier application, enterprise enquiry, support
app.post('/api/v1/enquiries', (req, res) => {
  const { type, ...data } = req.body;
  if (!type) return res.status(400).json({ error: 'Enquiry type is required.' });

  const enquiry = {
    id: uuidv4(),
    type,
    data,
    status: 'received',
    created: new Date().toISOString()
  };
  DB.enquiries.push(enquiry);

  const responseMessages = {
    carrier: 'Your fleet application is received. Our carrier team will contact you within 24 hours.',
    enterprise: 'Request received! An enterprise specialist will reach you within 1 business day.',
    support: 'Message sent! Our support team will respond within 2 hours.'
  };

  res.status(201).json({
    success: true,
    enquiry: { id: enquiry.id, type, status: 'received' },
    message: responseMessages[type] || 'Your enquiry has been received.'
  });
});

// ═══════════════════════════════════════════════════════════
// ROUTES — DASHBOARD STATS
// ═══════════════════════════════════════════════════════════

app.get('/api/v1/dashboard', requireAuth, (req, res) => {
  const userBookings = DB.bookings.filter(b => b.userId === req.userId);
  const userBookingIds = userBookings.map(b => b.id);
  const docs = DB.documents.filter(d => userBookingIds.includes(d.bookingId));

  const active = userBookings.filter(b => b.status !== 'delivered').length;
  const inTransit = userBookings.filter(b => b.status === 'in_transit').length;
  const escrowTotal = userBookings.filter(b => b.escrow === 'held').reduce((s, b) => s + b.price, 0);
  const totalSpend = userBookings.reduce((s, b) => s + b.price, 0);

  res.json({
    success: true,
    stats: {
      activeBookings: active,
      inTransit,
      escrowHeld: escrowTotal,
      totalSpend,
      savedVsMarket: Math.round(totalSpend * 0.12),
      documentsReady: docs.filter(d => d.status === 'ready').length,
      totalBookings: userBookings.length
    },
    recentBookings: userBookings.slice(-5).reverse()
  });
});

// ═══════════════════════════════════════════════════════════
// SERVE FRONTEND
// ═══════════════════════════════════════════════════════════

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// ═══════════════════════════════════════════════════════════
// ERROR HANDLING
// ═══════════════════════════════════════════════════════════

app.use((err, req, res, next) => {
  console.error('Server Error:', err.message);
  res.status(500).json({ error: 'Internal server error.' });
});

// ═══════════════════════════════════════════════════════════
// START
// ═══════════════════════════════════════════════════════════

app.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════════╗
║        NAVEXA OCEAN Server Running           ║
╠══════════════════════════════════════════════╣
║  URL:      http://localhost:${PORT}              ║
║  API:      http://localhost:${PORT}/api/v1/      ║
║  Carriers: ${DB.carriers.length} carriers loaded               ║
║  Users:    ${DB.users.length} users in database              ║
╚══════════════════════════════════════════════╝
  `);
});

module.exports = app;
