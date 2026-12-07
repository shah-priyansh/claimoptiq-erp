import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import reportWebVitals from './reportWebVitals';

// "ResizeObserver loop completed with undelivered notifications" is a benign
// browser warning (an element resized while observers were being delivered —
// e.g. a dropdown or auto-growing textarea opening). It harms nothing, but the
// CRA dev overlay treats it as a crash. Swallow only that message; every other
// error still reaches the overlay and the console.
const isResizeObserverNoise = (msg) => /ResizeObserver loop/.test(String(msg || ''));
// Capture phase: the overlay's listener is registered before this file runs,
// and capture listeners on window fire ahead of it.
window.addEventListener('error', (e) => {
  if (isResizeObserverNoise(e.message)) e.stopImmediatePropagation();
}, true);

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
