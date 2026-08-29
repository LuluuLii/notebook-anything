import { Routes, Route, Navigate } from "react-router-dom";
import Sidebar from "./layout/Sidebar";
import Narrative from "./views/Narrative";
import Practice from "./views/Practice";
import Knowledge from "./views/Knowledge";
import Projects from "./views/Projects";
import Sessions from "./views/Sessions";
import Skills from "./views/Skills";

export default function App() {
  return (
    <div className="app-shell">
      <Sidebar />
      <main className="app-main">
        <Routes>
          <Route path="/" element={<Navigate to="/narrative" replace />} />
          <Route path="/narrative" element={<Narrative />} />
          <Route path="/knowledge" element={<Knowledge />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/sessions" element={<Sessions />} />
          <Route path="/practice" element={<Navigate to="/practice/cards" replace />} />
          <Route path="/practice/:tab" element={<Practice />} />
          <Route path="/skills" element={<Skills />} />
          <Route path="*" element={<Navigate to="/narrative" replace />} />
        </Routes>
      </main>
    </div>
  );
}
