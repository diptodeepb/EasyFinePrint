import React, { Suspense, lazy, useState, useCallback } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Header from './components/Header';
import Footer from './components/Footer';
import BackToTop from './components/BackToTop';
import ScrollToTop from './components/ScrollToTop';
import ErrorBoundary from './components/ErrorBoundary';
import Preloader from './components/Preloader';
import InteractiveBackground from './components/InteractiveBackground';

const Home = lazy(() => import('./pages/Home'));
const Features = lazy(() => import('./pages/Features'));
const PolicyDetail = lazy(() => import('./pages/PolicyDetail'));
const TermsOfUse = lazy(() => import('./pages/TermsOfUse'));
const PrivacyPolicy = lazy(() => import('./pages/PolicyDoc'));

function RouteFallback() {
  return (
    <div className="min-h-[50vh] flex items-center justify-center font-mono text-xs text-[#1c1917] dark:text-zinc-200">
      Loading view...
    </div>
  );
}

export default function App() {
  const [appReady, setAppReady] = useState(false);

  const handlePreloaderExit = useCallback(() => {
    setAppReady(true);
  }, []);

  return (
    <BrowserRouter>
      <ScrollToTop />
      <Preloader onExitStart={handlePreloaderExit} />
      <InteractiveBackground />
      <div
        className={`relative z-10 min-h-screen min-h-[100dvh] w-full overflow-x-hidden flex flex-col bg-transparent text-[#1c1917] dark:text-zinc-100 selection:bg-[#ded6c6] dark:selection:bg-zinc-800 selection:text-[#1c1917] dark:selection:text-white transition-opacity duration-300 ease-out ${
          appReady ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <Header />

        <main className="flex-1 w-full">
          <ErrorBoundary>
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/features" element={<Features />} />
                <Route path="/policies/:id" element={<PolicyDetail />} />
                <Route path="/terms" element={<TermsOfUse />} />
                <Route path="/privacy" element={<PrivacyPolicy />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </ErrorBoundary>
        </main>

        <BackToTop />

        <Footer />
      </div>
    </BrowserRouter>
  );
}
