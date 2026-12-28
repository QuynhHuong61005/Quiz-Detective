import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { AuthPage } from './pages/AuthPage';
import { LibraryPage } from './pages/LibraryPage';
import { QuizBuilderPage } from './pages/QuizBuilderPage';
import { HostRoomPage } from './pages/HostRoomPage';
import { PlayRoomPage } from './pages/PlayRoomPage';
import { SoloPlayPage } from './pages/SoloPlayPage';
import { ReportsPage } from './pages/ReportsPage';
import { DetectiveProfilePage } from './pages/DetectiveProfilePage';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Layout><HomePage /></Layout>} />
      <Route path="/auth" element={<Layout><AuthPage /></Layout>} />
      <Route path="/library" element={<Layout><LibraryPage /></Layout>} />
      <Route path="/builder" element={<Layout><QuizBuilderPage /></Layout>} />
      <Route path="/builder/:id" element={<Layout><QuizBuilderPage /></Layout>} />
      <Route path="/solo" element={<Layout><SoloPlayPage /></Layout>} />
      <Route path="/reports" element={<Layout><ReportsPage /></Layout>} />
      <Route path="/detective" element={<Layout><DetectiveProfilePage /></Layout>} />
      <Route path="/detective/:code" element={<Layout><DetectiveProfilePage /></Layout>} />
      <Route path="/host/:roomCode" element={<Layout hideNav><HostRoomPage /></Layout>} />
      <Route path="/play/:roomCode" element={<Layout hideNav><PlayRoomPage /></Layout>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
