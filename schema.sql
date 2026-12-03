CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('farmer','consumer')),
  salt TEXT NOT NULL,
  hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS users_name_role ON users(name COLLATE NOCASE, role);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  farmer_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  cat TEXT NOT NULL,
  price REAL NOT NULL CHECK(price >= 1),
  stock REAL NOT NULL CHECK(stock >= 0),
  unit TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  consumer_id TEXT NOT NULL REFERENCES users(id),
  farmer_id TEXT NOT NULL REFERENCES users(id),
  total REAL NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('Approved','Shipped','Delivered','Cancelled')),
  ts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS order_items (
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  price REAL NOT NULL,
  unit TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK(qty > 0),
  PRIMARY KEY(order_id, product_id)
);
CREATE TRIGGER IF NOT EXISTS reserve_order_stock BEFORE INSERT ON order_items
BEGIN
  SELECT RAISE(ABORT, 'out of stock') WHERE (SELECT stock FROM products WHERE id=NEW.product_id) < NEW.qty;
END;
CREATE TRIGGER IF NOT EXISTS reduce_order_stock AFTER INSERT ON order_items
BEGIN
  UPDATE products SET stock=stock-NEW.qty WHERE id=NEW.product_id;
END;
CREATE TRIGGER IF NOT EXISTS restock_cancelled_order AFTER UPDATE OF status ON orders
WHEN OLD.status='Approved' AND NEW.status='Cancelled'
BEGIN
  UPDATE products SET stock=stock+(SELECT COALESCE(SUM(qty),0) FROM order_items WHERE order_id=NEW.id)
  WHERE id IN (SELECT product_id FROM order_items WHERE order_id=NEW.id);
END;
CREATE INDEX IF NOT EXISTS orders_farmer_time ON orders(farmer_id, ts DESC);
CREATE INDEX IF NOT EXISTS orders_consumer_time ON orders(consumer_id, ts DESC);
