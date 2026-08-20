import { createRoot } from 'react-dom/client';
import 'md-wx/dist/style.css';

import { SidepanelApp } from './sidepanelApp';
import './sidepanel.css';

createRoot(document.getElementById('root')!).render(<SidepanelApp />);
