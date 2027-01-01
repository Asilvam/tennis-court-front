import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider } from './components/AuthContext.tsx';
import Home from './components/Home.tsx';
import Navigation from './components/Navigation.tsx';
import Footer from './components/Footer.tsx';
import InactivityLogout from "./components/InactivityLogout.tsx";
import AppLoader from './components/AppLoader.tsx';
import './hooks/useUnsavedCategoryChanges';
import { MembershipSessionBoundary } from './components/MembershipSessionBoundary';
import { AuthSessionBoundary } from './components/AuthSessionBoundary';

const AdminHomeCarousel = lazy(() => import('./components/AdminHomeCarousel'));

const Login = lazy(() => import('./components/Login.tsx'));
const Dashboard = lazy(() => import('./components/Dashboard.tsx'));
const PlayerForm = lazy(() => import('./components/PlayerForm.tsx'));
const AdminRegister = lazy(() => import('./components/AdminRegister.tsx'));
const ReservationSummary = lazy(() => import("./components/ReservationSummary.tsx"));
const Unauthorized = lazy(() => import("./components/Unauthorized.tsx"));
const NotFound = lazy(() => import("./components/NotFound.tsx"));
const MyHistoryReserve = lazy(() => import("./components/MyHistoryReserve.tsx"));
const AdminReserves = lazy(() => import("./components/AdminReserves.tsx"));
const MemberTournaments = lazy(() => import('./features/tournaments/MemberTournaments'));
const TournamentPaymentReturn = lazy(() => import('./features/tournaments/MemberTournaments').then(module => ({default:module.TournamentPaymentReturn})));
const AdminTournaments = lazy(() => import("./features/tournaments/AdminTournaments.tsx"));
const MatchResultUpdate = lazy(() => import("./components/MatchResultUpdate.tsx"));
const MultipleBookingForm = lazy(() => import("./components/MultipleBookingForm.tsx"));
const ResetPassword = lazy(() => import("./components/ResetPassword.tsx"));
const ConfirmPasswordReset = lazy(() => import('./components/ConfirmPasswordReset.tsx'));
const Ranking = lazy(() => import("./components/Ranking.tsx"));
const PlayerProfile = lazy(() => import("./components/PlayerProfile.tsx"));
const PaymentSuccess = lazy(() => import("./pages/payment/PaymentSuccess.tsx"));
const PaymentFailure = lazy(() => import("./pages/payment/PaymentFailure.tsx"));
const PaymentPending = lazy(() => import("./pages/payment/PaymentPending.tsx"));
const AdminCategoriesPlayer = lazy(() => import("./components/AdminCategoriesPlayer.tsx"));
const AdminMembershipPayments = lazy(() => import('./components/AdminMembershipPayments.tsx'));
const AdminNews = lazy(() => import('./components/AdminNews.tsx'));
const MembershipPayments = lazy(() => import('./components/MembershipPayments.tsx'));
const MembershipPaymentReturn = lazy(() => import('./components/MembershipPaymentReturn.tsx'));

const App: React.FC = () => {
       const routeFallback = <AppLoader text="Cargando vista..." className="app-route-loader" />;

       return (
              <AuthProvider>
                     <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
                            <InactivityLogout /> {/* Auto logout component */}
                            <AuthSessionBoundary>
                            <div className="app-shell">
                                   <Navigation />
                                   <div className="app-content-wrapper">
                                          <Suspense fallback={routeFallback}>
                                                 <MembershipSessionBoundary>
                                                 <Routes>
                                                        <Route path="/monthlypayments" element={<ProtectedRoute><MembershipPayments /></ProtectedRoute>} />
                                                        <Route path="/monthlypayments/return" element={<ProtectedRoute><MembershipPaymentReturn /></ProtectedRoute>} />
                                                        <Route path="/"
                                                               element={<Home />} />
                                                        <Route path="/login"
                                                               element={<Login />} />
                                                        <Route path="/recuperar-contrasena" element={<ResetPassword />} />
                                                        <Route path="/restablecer-contrasena" element={<ConfirmPasswordReset />} />
                                                        <Route path="/register"
                                                               element={<PlayerForm />} />
                                                        <Route path="/summary"
                                                               element={<ReservationSummary />} />
                                                        <Route path="/ranking"
                                                               element={<Ranking />} />
                                                        <Route path="/dashboard"
                                                               element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                                                        <Route path="/profile"
                                                               element={<ProtectedRoute><PlayerProfile /></ProtectedRoute>} />
                                                        <Route path="/myhistory"
                                                               element={<ProtectedRoute><MyHistoryReserve /></ProtectedRoute>} />
                                                        <Route path="/updatematch"
                                                               element={<ProtectedRoute><MatchResultUpdate /></ProtectedRoute>} />
                                                        <Route path="/adminregister"
                                                               element={<ProtectedRoute adminOnly={true}><AdminRegister /></ProtectedRoute>} />
                                                        <Route path="/adminpayments" element={<ProtectedRoute adminOnly={true}><AdminMembershipPayments /></ProtectedRoute>} />
                                                        <Route path="/tournaments" element={<MemberTournaments />} />
                                                        <Route path="/tournaments/return" element={<ProtectedRoute><TournamentPaymentReturn /></ProtectedRoute>} />
                                                        <Route path="/tournaments/:id" element={<MemberTournaments />} />
                                                        <Route path="/adminchampionships" element={<ProtectedRoute adminOnly={true}><AdminTournaments /></ProtectedRoute>} />
                                                        <Route path="/adminnews" element={<ProtectedRoute adminOnly><AdminNews /></ProtectedRoute>} />
                                                        <Route path="/admincarousel" element={<ProtectedRoute adminOnly><AdminHomeCarousel /></ProtectedRoute>} />
                                                        <Route path="/adminreserves"
                                                               element={<ProtectedRoute adminOnly={true}><AdminReserves /></ProtectedRoute>} />
                                                        <Route path="/multibooking"
                                                               element={<ProtectedRoute adminOnly={true} profesorAllowed={true}><MultipleBookingForm /></ProtectedRoute>} />
                                                        <Route path="/resetpassword"
                                                               element={<ProtectedRoute adminOnly={true}><ResetPassword adminRequest /></ProtectedRoute>} />
                                                        <Route
                                                            path="/admincategories"
                                                            element={<ProtectedRoute adminOnly={true}><AdminCategoriesPlayer /></ProtectedRoute>}
                                                        />
                                                        <Route path="/payment/success" element={<ProtectedRoute><PaymentSuccess /></ProtectedRoute>} />
                                                        <Route path="/payment/failure" element={<ProtectedRoute><PaymentFailure /></ProtectedRoute>} />
                                                        <Route path="/payment/pending" element={<ProtectedRoute><PaymentPending /></ProtectedRoute>} />
                                                        <Route path="/unauthorized" element={<Unauthorized />} />
                                                        <Route path="*" element={<NotFound />} />
                                                 </Routes>
                                                 </MembershipSessionBoundary>
                                          </Suspense>
                                   </div>
                                   <Footer />
                            </div>
                            </AuthSessionBoundary>
                     </Router>
              </AuthProvider>
       );
};

export default App;
