// Dark Mode Toggle Script
// Handles dark mode initialization, toggle, and persistence

// Dark Mode Toggle Script
// Handles dark mode initialization, toggle, and persistence

function initDarkMode() {
    // Check if dark mode preference exists in localStorage
    const darkModePreference = localStorage.getItem('darkMode');
    const prefersDarkMode = window.matchMedia('(prefers-color-scheme: dark)').matches;
    
    // Set initial dark mode state based on preference or system settings
    if (darkModePreference === 'enabled' || (darkModePreference === null && prefersDarkMode)) {
        enableDarkMode();
    } else if (darkModePreference === 'disabled') {
        disableDarkMode();
    }
    
    // Create and insert dark mode toggle button if not already present
    createThemeToggleButton();
}

// Try to initialize immediately (for pages without dynamic navbar)
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDarkMode);
} else {
    // DOM already loaded, check if navbar is already present
    if (document.querySelector('.navbar-logo')) {
        initDarkMode();
    } else {
        // Wait for navbar to be loaded dynamically
        document.addEventListener('navbarLoaded', initDarkMode);
        // Also set a fallback timeout in case navbarLoaded doesn't fire
        setTimeout(() => {
            if (!document.querySelector('.theme-toggle')) {
                initDarkMode();
            }
        }, 1000);
    }
}

function createThemeToggleButton() {
    // Check if button already exists
    if (document.querySelector('.theme-toggle')) {
        attachToggleListener();
        return;
    }
    
    // Create toggle button and insert it into the navbar
    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'theme-toggle';
    toggleBtn.setAttribute('aria-label', 'Toggle dark mode');
    toggleBtn.setAttribute('title', 'Toggle dark mode');
    
    // Set content immediately based on current dark mode state
    const isDarkMode = document.documentElement.classList.contains('dark-mode');
    toggleBtn.textContent = isDarkMode ? '☀️' : '🌙';
    
    // Try to insert in navbar next to logo
    const navbarLogo = document.querySelector('.navbar-logo');
    const navbarHeader = document.querySelector('.navbar-header');
    const navbarContainer = document.querySelector('.navbar-container');
    
    console.log('Navbar logo element:', navbarLogo);
    console.log('Navbar header element:', navbarHeader);
    
    if (navbarLogo) {
        // Insert button inside the logo link, right after the logo image
        console.log('Appending toggle to navbar-logo');
        navbarLogo.appendChild(toggleBtn);
    } else if (navbarHeader) {
        // Fallback: insert button next to logo in navbar-header
        console.log('Appending toggle to navbar-header');
        navbarHeader.appendChild(toggleBtn);
    } else if (navbarContainer) {
        // Fallback: insert in navbar container
        console.log('Appending toggle to navbar-container');
        navbarContainer.insertBefore(toggleBtn, navbarContainer.firstChild);
    } else {
        // Fallback: insert at fixed position
        console.log('Using body fallback');
        document.body.appendChild(toggleBtn);
        toggleBtn.style.cssText = 'position: fixed; z-index: 999; background: transparent; border: 1px solid #999; color: #333; padding: 8px 12px; border-radius: 6px; cursor: pointer; font-size: 18px; transition: all 0.3s ease; height: 40px; width: 40px; display: flex; align-items: center; justify-content: center; line-height: 1;';
    }
    
    attachToggleListener();
}

function attachToggleListener() {
    const toggleBtn = document.querySelector('.theme-toggle');
    if (toggleBtn) {
        toggleBtn.addEventListener('click', toggleDarkMode);
    }
}

function updateToggleButtonContent() {
    const toggleBtn = document.querySelector('.theme-toggle');
    if (toggleBtn) {
        const isDarkMode = document.documentElement.classList.contains('dark-mode');
        toggleBtn.textContent = isDarkMode ? '☀️' : '🌙';
    }
}

function toggleDarkMode() {
    if (document.documentElement.classList.contains('dark-mode')) {
        disableDarkMode();
    } else {
        enableDarkMode();
    }
}

function enableDarkMode() {
    document.documentElement.classList.add('dark-mode');
    localStorage.setItem('darkMode', 'enabled');
    updateToggleButtonContent();
    
    // Dispatch custom event for any components that need to respond
    document.dispatchEvent(new CustomEvent('darkModeEnabled'));
}

function disableDarkMode() {
    document.documentElement.classList.remove('dark-mode');
    localStorage.setItem('darkMode', 'disabled');
    updateToggleButtonContent();
    
    // Dispatch custom event for any components that need to respond
    document.dispatchEvent(new CustomEvent('darkModeDisabled'));
}

// Listen for system theme preference changes
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    if (localStorage.getItem('darkMode') === null) {
        if (e.matches) {
            enableDarkMode();
        } else {
            disableDarkMode();
        }
    }
});
