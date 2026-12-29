import { Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { ActivitiesList } from './components/ActivitiesList';
import { ActivityDetail } from './components/ActivityDetail';
import { Layout } from './components/Layout';
import { GuestRoute } from './components/GuestRoute';
import { ProtectedRoute } from './components/ProtectedRoutes';
import { Login } from './components/Login';
import { Register } from './components/Register';
import { Home } from './components/Home';
import { Chat } from './components/Chat';
import { ActivityForm } from './components/ActivityForm';
import { ReportForm } from './components/ReportForm';
import { MyActivities } from './components/MyActivities';
import { MyActivitiesCalendar } from './components/MyActivitiescalendar';
import { UserPreferences } from './components/UserPreferences';
import { useMatomoPageView } from './hooks/useMatomoPageViews';

export function App() {
  useMatomoPageView();
  return (
    <ThemeProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route element={<GuestRoute />}>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route path="/" element={<Home />} />
            <Route path="/chat" element={<Chat />} />
            <Route path="/activities" element={<ActivitiesList />} />
            <Route path="/activities/:id" element={<ActivityDetail />} />
            <Route path="/my-activities" element={<MyActivities />} />
            <Route path="/my-activities/calendar" element={<MyActivitiesCalendar />} />
            <Route path="/preferences" element={<UserPreferences />} />
            <Route path="/reports/new" element={<ReportForm />} />
          </Route>

          <Route element={<ProtectedRoute roles={['USER','STORE_HOST', 'ADMIN']} />}>
            <Route path="/activities/new" element={<ActivityForm />} />
            <Route path="/activities/:id/edit" element={<ActivityForm />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </ThemeProvider>
  );
}