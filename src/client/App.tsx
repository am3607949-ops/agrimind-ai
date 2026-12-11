import { lazy, Suspense, type ReactNode } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth, type Role } from "./auth";
import { I18nProvider } from "./i18n";
import { ConfirmProvider, Loading, ToastProvider } from "./components/ui";
import { PublicLayout } from "./components/PublicLayout";
import { AppLayout } from "./components/AppLayout";
import { Home, About, HowItWorks, Features, AiTech, ForFarmers, ForFactories, Contact } from "./pages/public/Public";
import { Login, Register, Forgot, Reset } from "./pages/public/Auth";

const Dashboard = lazy(() => import("./pages/app/Dashboard"));
const Crops = lazy(() => import("./pages/app/Crops"));
const CropDetail = lazy(() => import("./pages/app/Crops").then((m) => ({ default: m.CropDetail })));
const Requests = lazy(() => import("./pages/app/Requests"));
const RequestDetail = lazy(() => import("./pages/app/RequestDetail"));
const Market = lazy(() => import("./pages/app/Market"));
const Opportunities = lazy(() => import("./pages/app/Offers").then((m) => ({ default: m.Opportunities })));
const Offers = lazy(() => import("./pages/app/Offers"));
const Orders = lazy(() => import("./pages/app/Orders"));
const OrderDetail = lazy(() => import("./pages/app/OrderDetail"));
const Fleet = lazy(() => import("./pages/app/Fleet"));
const Shipments = lazy(() => import("./pages/app/Fleet").then((m) => ({ default: m.Shipments })));
const DataCenter = lazy(() => import("./pages/app/DataCenter"));
const DatasetView = lazy(() => import("./pages/app/DatasetView"));
const Analyst = lazy(() => import("./pages/app/Analyst"));
const Predictions = lazy(() => import("./pages/app/Predictions"));
const Analytics = lazy(() => import("./pages/app/Analytics"));
const Notifications = lazy(() => import("./pages/app/Notifications"));
const Profile = lazy(() => import("./pages/app/Profile"));
const SearchPage = lazy(() => import("./pages/app/Notifications").then((m) => ({ default: m.SearchPage })));
const AdminUsers = lazy(() => import("./pages/app/Admin").then((m) => ({ default: m.AdminUsers })));
const AdminLogs = lazy(() => import("./pages/app/Admin").then((m) => ({ default: m.AdminLogs })));
const AdminSettings = lazy(() => import("./pages/app/Admin").then((m) => ({ default: m.AdminSettings })));
const AdminAI = lazy(() => import("./pages/app/Admin").then((m) => ({ default: m.AdminAI })));
const AdminMessages = lazy(() => import("./pages/app/Admin").then((m) => ({ default: m.AdminMessages })));
const AdminReports = lazy(() => import("./pages/app/Admin").then((m) => ({ default: m.AdminReports })));

function Protected({ children, roles }: { children: ReactNode; roles?: Role[] }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Loading />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/app" replace />;
  return <>{children}</>;
}
const R = (el: ReactNode, roles?: Role[]) => <Protected roles={roles}><Suspense fallback={<Loading />}>{el}</Suspense></Protected>;

export default function App() {
  return (
    <I18nProvider>
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>
            <HashRouter>
              <Routes>
                <Route element={<PublicLayout />}>
                  <Route path="/" element={<Home />} />
                  <Route path="/about" element={<About />} />
                  <Route path="/how-it-works" element={<HowItWorks />} />
                  <Route path="/features" element={<Features />} />
                  <Route path="/ai-technology" element={<AiTech />} />
                  <Route path="/farmers" element={<ForFarmers />} />
                  <Route path="/factories" element={<ForFactories />} />
                  <Route path="/contact" element={<Contact />} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/register" element={<Register />} />
                  <Route path="/forgot-password" element={<Forgot />} />
                  <Route path="/reset-password" element={<Reset />} />
                </Route>
                <Route path="/app" element={<Protected><AppLayout /></Protected>}>
                  <Route index element={R(<Dashboard />)} />
                  <Route path="crops" element={R(<Crops />, ["farmer", "admin"])} />
                  <Route path="crops/:id" element={R(<CropDetail />)} />
                  <Route path="market" element={R(<Market />, ["factory", "admin"])} />
                  <Route path="requests" element={R(<Requests />, ["factory", "admin"])} />
                  <Route path="requests/:id" element={R(<RequestDetail />, ["factory", "admin"])} />
                  <Route path="opportunities" element={R(<Opportunities />, ["farmer"])} />
                  <Route path="offers" element={R(<Offers />, ["farmer", "factory", "admin"])} />
                  <Route path="orders" element={R(<Orders />)} />
                  <Route path="orders/:id" element={R(<OrderDetail />)} />
                  <Route path="fleet" element={R(<Fleet />, ["supplier", "admin"])} />
                  <Route path="shipments" element={R(<Shipments />, ["supplier", "admin"])} />
                  <Route path="data" element={R(<DataCenter />)} />
                  <Route path="data/:id" element={R(<DatasetView />)} />
                  <Route path="analyst" element={R(<Analyst />)} />
                  <Route path="predictions" element={R(<Predictions />)} />
                  <Route path="analytics" element={R(<Analytics />)} />
                  <Route path="notifications" element={R(<Notifications />)} />
                  <Route path="profile" element={R(<Profile />)} />
                  <Route path="search" element={R(<SearchPage />)} />
                  <Route path="admin/users" element={R(<AdminUsers />, ["admin"])} />
                  <Route path="admin/logs" element={R(<AdminLogs />, ["admin"])} />
                  <Route path="admin/settings" element={R(<AdminSettings />, ["admin"])} />
                  <Route path="admin/ai" element={R(<AdminAI />, ["admin"])} />
                  <Route path="admin/messages" element={R(<AdminMessages />, ["admin"])} />
                  <Route path="admin/reports" element={R(<AdminReports />, ["admin"])} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </HashRouter>
          </AuthProvider>
        </ConfirmProvider>
      </ToastProvider>
    </I18nProvider>
  );
}
