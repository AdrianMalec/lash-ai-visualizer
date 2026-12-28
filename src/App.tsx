import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Index from "./pages/Index.tsx";
import NotFound from "./pages/NotFound.tsx";
import Auth from "./pages/Auth.tsx";
import Admin from "./pages/Admin.tsx";
import SalonPanel from "./pages/SalonPanel.tsx";
import SalonProfile from "./pages/SalonProfile.tsx";
import ResetPassword from "./pages/ResetPassword.tsx";
import Bookings from "./pages/Bookings";
import Payment from "./pages/Payment";
import MockCheckout from "./pages/MockCheckout";
import Visualizations from "./pages/Visualizations";
import { ApprovalGuard } from "./components/ApprovalGuard";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <ApprovalGuard />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/auth" element={<Auth />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/salon" element={<SalonPanel />} />
          <Route path="/salon/:id" element={<SalonProfile />} />
          <Route path="/bookings" element={<Bookings />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/payment" element={<Payment />} />
          <Route path="/mock-checkout" element={<MockCheckout />} />
          <Route path="/visualizations" element={<Visualizations />} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
