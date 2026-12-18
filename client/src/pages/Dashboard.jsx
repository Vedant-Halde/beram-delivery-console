
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";

const ORDER_TRANSITIONS = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PREPARING", "CANCELLED"],
  PREPARING: ["READY_FOR_PICKUP", "CANCELLED"],
  READY_FOR_PICKUP: ["PICKED_UP", "CANCELLED"],
  PICKED_UP: ["OUT_FOR_DELIVERY", "CANCELLED"],
  OUT_FOR_DELIVERY: ["DELIVERED", "CANCELLED"],
  DELIVERED: [],
  CANCELLED: [],
};

const DELIVERY_TRANSITIONS = {
  ASSIGNED: ["ACCEPTED"],
  ACCEPTED: ["PICKED_UP", "FAILED"],
  PICKED_UP: ["IN_TRANSIT", "FAILED"],
  IN_TRANSIT: ["DELIVERED", "FAILED"],
  DELIVERED: [],
  FAILED: [],
  CANCELLED: [],
};

function formatStatus(status = "") {
  return status.replaceAll("_", " ");
}

function Status({ value }) {
  return <span className={`status status-${value?.toLowerCase()}`}>{formatStatus(value)}</span>;
}

function Section({ title, children, action }) {
  return (
    <section className="dashboard-section">
      <div className="section-heading">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Dashboard() {
  const { user, logout } = useAuth();
  const isAdmin = user?.role === "ADMIN";

  const [orders, setOrders] = useState([]);
  const [riders, setRiders] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [orderForm, setOrderForm] = useState({
    customerName: "",
    customerPhone: "",
    deliveryAddress: "",
    items: '[{"name":"Sample item","quantity":1,"price":100}]',
    totalAmount: "100",
    latitude: "",
    longitude: "",
  });

  const [riderForm, setRiderForm] = useState({
    name: "",
    email: "",
    password: "",
    phone: "",
    vehicleType: "BIKE",
    vehicleNumber: "",
  });

  const [availability, setAvailability] = useState(
    user?.rider?.isAvailable ?? null
  );

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      if (isAdmin) {
        const [ordersRes, ridersRes, deliveriesRes] = await Promise.all([
          api.get("/orders"),
          api.get("/riders"),
          api.get("/deliveries"),
        ]);

        setOrders(ordersRes.data.orders || []);
        setRiders(ridersRes.data.riders || []);
        setDeliveries(deliveriesRes.data.deliveries || []);
      } else {
        const deliveriesRes = await api.get("/deliveries");
        setDeliveries(deliveriesRes.data.deliveries || []);
      }
    } catch (err) {
      setError(err.response?.data?.message || "Unable to load dashboard data.");
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const runAction = async (action, successMessage) => {
    setBusy(true);
    setError("");
    setMessage("");

    try {
      await action();
      setMessage(successMessage);
      await loadDashboard();
    } catch (err) {
      setError(err.response?.data?.message || "The operation could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  const createOrder = async (event) => {
    event.preventDefault();

    let items;

    try {
      items = JSON.parse(orderForm.items);
      if (!Array.isArray(items) || items.length === 0) {
        throw new Error("Items must be a non-empty array.");
      }
    } catch {
      setError("Enter valid JSON for order items.");
      return;
    }

    const payload = {
      customerName: orderForm.customerName.trim(),
      customerPhone: orderForm.customerPhone.trim(),
      deliveryAddress: orderForm.deliveryAddress.trim(),
      items,
      totalAmount: Number(orderForm.totalAmount),
    };

    if (orderForm.latitude !== "" && orderForm.longitude !== "") {
      payload.latitude = Number(orderForm.latitude);
      payload.longitude = Number(orderForm.longitude);
    }

    await runAction(
      () => api.post("/orders", payload),
      "Order created successfully."
    );

    setOrderForm({
      customerName: "",
      customerPhone: "",
      deliveryAddress: "",
      items: '[{"name":"Sample item","quantity":1,"price":100}]',
      totalAmount: "100",
      latitude: "",
      longitude: "",
    });
  };

  const createRider = async (event) => {
    event.preventDefault();

    await runAction(
      () => api.post("/riders", riderForm),
      "Rider account created successfully."
    );

    setRiderForm({
      name: "",
      email: "",
      password: "",
      phone: "",
      vehicleType: "BIKE",
      vehicleNumber: "",
    });
  };

  const updateOrderStatus = (orderId, status) => {
    runAction(
      () => api.patch(`/orders/${orderId}/status`, { status }),
      `Order status updated to ${formatStatus(status)}.`
    );
  };

  const assignDelivery = (orderId) => {
    runAction(
      () => api.post("/deliveries/assign", { orderId }),
      "Delivery assigned successfully."
    );
  };

  const updateRiderAvailability = (riderId, isAvailable) => {
    runAction(
      () => api.patch(`/riders/${riderId}/availability`, { isAvailable }),
      "Rider availability updated."
    );
  };

  const updateRiderStatus = (riderId, isActive) => {
    runAction(
      () => api.patch(`/riders/${riderId}/status`, { isActive }),
      `Rider ${isActive ? "activated" : "deactivated"}.`
    );
  };

  const updateMyAvailability = async () => {
    const nextValue = availability !== true;

    await runAction(async () => {
      const response = await api.patch("/riders/me/availability", {
        isAvailable: nextValue,
      });

      setAvailability(response.data.rider?.isAvailable ?? nextValue);
    }, `You are now ${nextValue ? "available" : "unavailable"}.`);
  };

  const acceptDelivery = (deliveryId) => {
    runAction(
      () => api.patch(`/deliveries/${deliveryId}/accept`),
      "Delivery accepted."
    );
  };

  const updateDeliveryStatus = (deliveryId, status) => {
    runAction(
      () => api.patch(`/deliveries/${deliveryId}/status`, { status }),
      `Delivery status updated to ${formatStatus(status)}.`
    );
  };

  if (loading) {
    return <div className="loading-screen">Loading dashboard...</div>;
  }

  const pendingOrders = orders.filter((o) => o.status === "PENDING").length;
  const activeDeliveries = deliveries.filter((d) =>
    ["ASSIGNED", "ACCEPTED", "PICKED_UP", "IN_TRANSIT"].includes(d.status)
  ).length;
  const availableRiders = riders.filter(
    (r) => r.isAvailable && r.user?.isActive
  ).length;

  return (
    <div className="dashboard">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark small">B</div>
          <span>BERAM <strong>Delivery Console</strong></span>
        </div>

        <div className="user-section">
          <div>
            <strong>{user?.name || "User"}</strong>
            <span className="role-label">{user?.role}</span>
          </div>
          <button className="logout-button" onClick={logout}>Logout</button>
        </div>
      </header>

      <main className="dashboard-content">
        <p className="eyebrow">{isAdmin ? "ADMINISTRATION" : "RIDER PORTAL"}</p>
        <h1>{isAdmin ? "Operations Dashboard" : "My Deliveries"}</h1>
        <p className="dashboard-subtitle">
          {isAdmin
            ? "Manage orders, riders and delivery operations."
            : "Manage your availability and assigned deliveries."}
        </p>

        {error && <div className="alert alert-error">{error}</div>}
        {message && <div className="alert alert-success">{message}</div>}

        {isAdmin ? (
          <>
            <div className="dashboard-grid">
              <div className="feature-card">
                <h3>Total Orders</h3>
                <strong className="stat-number">{orders.length}</strong>
              </div>
              <div className="feature-card">
                <h3>Pending Orders</h3>
                <strong className="stat-number">{pendingOrders}</strong>
              </div>
              <div className="feature-card">
                <h3>Active Deliveries</h3>
                <strong className="stat-number">{activeDeliveries}</strong>
              </div>
              <div className="feature-card">
                <h3>Available Riders</h3>
                <strong className="stat-number">{availableRiders}</strong>
              </div>
            </div>

            <Section title="Create New Order">
              <form className="data-form" onSubmit={createOrder}>
                <div className="form-grid">
                  <label>
                    Customer name
                    <input required value={orderForm.customerName}
                      onChange={(e) => setOrderForm({ ...orderForm, customerName: e.target.value })} />
                  </label>
                  <label>
                    Customer phone
                    <input required value={orderForm.customerPhone}
                      onChange={(e) => setOrderForm({ ...orderForm, customerPhone: e.target.value })} />
                  </label>
                  <label className="full-width">
                    Delivery address
                    <input required value={orderForm.deliveryAddress}
                      onChange={(e) => setOrderForm({ ...orderForm, deliveryAddress: e.target.value })} />
                  </label>
                  <label>
                    Total amount
                    <input required type="number" min="0" step="0.01"
                      value={orderForm.totalAmount}
                      onChange={(e) => setOrderForm({ ...orderForm, totalAmount: e.target.value })} />
                  </label>
                  <label>
                    Latitude (optional)
                    <input type="number" step="any" value={orderForm.latitude}
                      onChange={(e) => setOrderForm({ ...orderForm, latitude: e.target.value })} />
                  </label>
                  <label>
                    Longitude (optional)
                    <input type="number" step="any" value={orderForm.longitude}
                      onChange={(e) => setOrderForm({ ...orderForm, longitude: e.target.value })} />
                  </label>
                  <label className="full-width">
                    Items (JSON array)
                    <textarea rows="3" required value={orderForm.items}
                      onChange={(e) => setOrderForm({ ...orderForm, items: e.target.value })} />
                  </label>
                </div>
                <button className="primary-button" disabled={busy}>Create Order</button>
              </form>
            </Section>

            <Section title={`Orders (${orders.length})`}>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Customer</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((order) => (
                      <tr key={order.id}>
                        <td>{order.orderNumber || order.id}</td>
                        <td>{order.customerName}<small>{order.customerPhone}</small></td>
                        <td>₹{Number(order.totalAmount).toFixed(2)}</td>
                        <td><Status value={order.status} /></td>
                        <td>
                          <div className="action-group">
                            {ORDER_TRANSITIONS[order.status]?.length > 0 && (
                              <select disabled={busy} defaultValue=""
                                onChange={(e) => {
                                  if (e.target.value) updateOrderStatus(order.id, e.target.value);
                                  e.target.value = "";
                                }}>
                                <option value="">Update status</option>
                                {ORDER_TRANSITIONS[order.status].map((s) =>
                                  <option key={s} value={s}>{formatStatus(s)}</option>
                                )}
                              </select>
                            )}
                            {order.status === "READY_FOR_PICKUP" &&
                              !deliveries.some((d) => d.orderId === order.id) && (
                                <button className="small-button" disabled={busy}
                                  onClick={() => assignDelivery(order.id)}>
                                  Assign
                                </button>
                              )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {orders.length === 0 && <tr><td colSpan="5">No orders found.</td></tr>}
                  </tbody>
                </table>
              </div>
            </Section>

            <Section title={`Riders (${riders.length})`}>
              <form className="data-form" onSubmit={createRider}>
                <h3>Add Rider</h3>
                <div className="form-grid">
                  <label>Name
                    <input required value={riderForm.name}
                      onChange={(e) => setRiderForm({ ...riderForm, name: e.target.value })} />
                  </label>
                  <label>Email
                    <input required type="email" value={riderForm.email}
                      onChange={(e) => setRiderForm({ ...riderForm, email: e.target.value })} />
                  </label>
                  <label>Password
                    <input required type="password" minLength="6" value={riderForm.password}
                      onChange={(e) => setRiderForm({ ...riderForm, password: e.target.value })} />
                  </label>
                  <label>Phone
                    <input value={riderForm.phone}
                      onChange={(e) => setRiderForm({ ...riderForm, phone: e.target.value })} />
                  </label>
                  <label>Vehicle type
                    <select value={riderForm.vehicleType}
                      onChange={(e) => setRiderForm({ ...riderForm, vehicleType: e.target.value })}>
                      <option value="BIKE">Bike</option>
                      <option value="SCOOTER">Scooter</option>
                      <option value="BICYCLE">Bicycle</option>
                      <option value="CAR">Car</option>
                    </select>
                  </label>
                  <label>Vehicle number
                    <input value={riderForm.vehicleNumber}
                      onChange={(e) => setRiderForm({ ...riderForm, vehicleNumber: e.target.value })} />
                  </label>
                </div>
                <button className="primary-button" disabled={busy}>Create Rider</button>
              </form>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Rider</th>
                      <th>Vehicle</th>
                      <th>Availability</th>
                      <th>Account</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {riders.map((rider) => (
                      <tr key={rider.id}>
                        <td>{rider.user?.name || rider.name}<small>{rider.user?.email}</small></td>
                        <td>{rider.vehicleType || "—"}<small>{rider.vehicleNumber || ""}</small></td>
                        <td>{rider.isAvailable ? "Available" : "Unavailable"}</td>
                        <td>{rider.user?.isActive ? "Active" : "Inactive"}</td>
                        <td>
                          <div className="action-group">
                            <button className="small-button" disabled={busy || !rider.user?.isActive}
                              onClick={() => updateRiderAvailability(rider.id, !rider.isAvailable)}>
                              {rider.isAvailable ? "Set Offline" : "Set Online"}
                            </button>
                            <button className="small-button secondary-button" disabled={busy}
                              onClick={() => updateRiderStatus(rider.id, !rider.user?.isActive)}>
                              {rider.user?.isActive ? "Deactivate" : "Activate"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {riders.length === 0 && <tr><td colSpan="5">No riders found.</td></tr>}
                  </tbody>
                </table>
              </div>
            </Section>

            <Section title={`Deliveries (${deliveries.length})`}>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Rider</th>
                      <th>Status</th>
                      <th>Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deliveries.map((delivery) => (
                      <tr key={delivery.id}>
                        <td>{delivery.order?.orderNumber || delivery.orderId}</td>
                        <td>{delivery.rider?.user?.name || "Not assigned"}</td>
                        <td><Status value={delivery.status} /></td>
                        <td>{delivery.updatedAt ? new Date(delivery.updatedAt).toLocaleString() : "—"}</td>
                      </tr>
                    ))}
                    {deliveries.length === 0 && <tr><td colSpan="4">No deliveries found.</td></tr>}
                  </tbody>
                </table>
              </div>
            </Section>
          </>
        ) : (
          <>
            <div className="welcome-card">
              <div>
                <h2>Availability</h2>
                <p>Control whether you can receive new delivery assignments.</p>
              </div>
              <button className="primary-button" onClick={updateMyAvailability} disabled={busy}>
                {availability === true ? "Go Offline" : "Go Online"}
              </button>
            </div>

            <Section title={`Assigned Deliveries (${deliveries.length})`}>
              <div className="delivery-grid">
                {deliveries.map((delivery) => {
                  const nextStatuses = DELIVERY_TRANSITIONS[delivery.status] || [];
                  const isAssigned = delivery.status === "ASSIGNED";

                  return (
                    <article className="delivery-card" key={delivery.id}>
                      <div className="section-heading">
                        <h3>{delivery.order?.orderNumber || `Delivery ${delivery.id}`}</h3>
                        <Status value={delivery.status} />
                      </div>
                      <p><strong>Customer:</strong> {delivery.order?.customerName || "—"}</p>
                      <p><strong>Phone:</strong> {delivery.order?.customerPhone || "—"}</p>
                      <p><strong>Address:</strong> {delivery.order?.deliveryAddress || "—"}</p>
                      <p><strong>Amount:</strong> ₹{Number(delivery.order?.totalAmount || 0).toFixed(2)}</p>

                      {isAssigned && (
                        <button className="primary-button" disabled={busy}
                          onClick={() => acceptDelivery(delivery.id)}>
                          Accept Delivery
                        </button>
                      )}

                      {nextStatuses.length > 0 && !isAssigned && (
                        <div className="action-group">
                          {nextStatuses.map((status) => (
                            <button key={status} className="small-button" disabled={busy}
                              onClick={() => updateDeliveryStatus(delivery.id, status)}>
                              {formatStatus(status)}
                            </button>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
                {deliveries.length === 0 && <p>No deliveries assigned yet.</p>}
              </div>
            </Section>
          </>
        )}

        <div className="dashboard-actions">
          <button className="secondary-button" onClick={loadDashboard} disabled={loading || busy}>
            Refresh Data
          </button>
        </div>
      </main>
    </div>
  );
}

export default Dashboard;
