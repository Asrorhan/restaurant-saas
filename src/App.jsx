import React, { useEffect, useState } from 'react';
import Kitchen from './components/Kitchen';
import Menu from './components/Menu';
import Admin from './components/Admin';
import RemoteOrder from './components/RemoteOrder';

// NANIM FOOD
import NanimMenu from './nanim/NanimMenu';
import NanimKitchen from './nanim/NanimKitchen';
import NanimDisplay from './nanim/NanimDisplay';
import NanimAdmin from './nanim/NanimAdmin';

export default function App() {
  const [currentPath, setCurrentPath] = useState(window.location.pathname);

  useEffect(() => {
    const handlePopState = () => setCurrentPath(window.location.pathname);
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const isNanimDomain = window.location.hostname.includes('nanim');

  // NANIM FOOD routes (istalgan domenda /nanim/... ishlashi uchun)
  if (currentPath === '/nanim/menu') return <NanimMenu />;
  if (currentPath === '/nanim/kitchen') return <NanimKitchen />;
  if (currentPath === '/nanim/display') return <NanimDisplay />;
  if (currentPath === '/nanim/admin') return <NanimAdmin />;

  // nanim-food.vercel.app domenida avtomatik NANIM FOOD ochiladi
  if (isNanimDomain) {
    if (currentPath === '/kitchen') return <NanimKitchen />;
    if (currentPath === '/display') return <NanimDisplay />;
    if (currentPath === '/admin') return <NanimAdmin />;
    return <NanimMenu />;
  }

  // Chayxana routes (chayxana.vercel.app da o'zgarishsiz)
  if (currentPath === '/kitchen') return <Kitchen />;
  if (currentPath === '/admin') return <Admin />;
  if (currentPath === '/menu') return <Menu />;

  return <RemoteOrder />;
}