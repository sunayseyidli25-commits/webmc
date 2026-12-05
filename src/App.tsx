import {BrowserRouter, Navigate, Route, Routes} from 'react-router-dom';
import {LandingPage} from './pages/LandingPage';
import {PlayPage} from './pages/PlayPage';
import {AdminPage} from './pages/AdminPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/play" element={<PlayPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
