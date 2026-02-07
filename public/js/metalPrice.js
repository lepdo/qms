document.addEventListener('DOMContentLoaded', function() {
    // DOM Elements
    const loadingSpinner = document.getElementById('loadingSpinner');

    // Show loading spinner
    function showLoading() {
        loadingSpinner.classList.add('active');
    }

    // Hide loading spinner
    function hideLoading() {
        loadingSpinner.classList.remove('active');
    }

    function showSkeleton() {
        const priceCards = document.querySelectorAll('.price-card');
        priceCards.forEach(card => {
            card.classList.add('hidden');
            const skeletonCard = document.createElement('div');
            skeletonCard.className = 'price-card skeleton-card';
            skeletonCard.innerHTML = `
                <div class="skeleton skeleton-label"></div>
                <div class="skeleton skeleton-input"></div>
            `;
            card.parentNode.insertBefore(skeletonCard, card);
        });
    }

    function hideSkeleton() {
        const skeletonCards = document.querySelectorAll('.skeleton-card');
        skeletonCards.forEach(card => card.remove());
        const priceCards = document.querySelectorAll('.price-card.hidden');
        priceCards.forEach(card => card.classList.remove('hidden'));
    }

    async function loadPrices() {
        showSkeleton(); // Show skeleton
        try {
            const response = await fetch('/api/prices');
            if (!response.ok) throw new Error('Failed to load prices');
            const prices = await response.json();

            hideSkeleton(); // Hide skeleton before populating
            for (const [key, value] of Object.entries(prices)) {
                document.getElementById(key).value = value;
            }
        } catch (err) {
            hideSkeleton(); // Hide skeleton on error
            showMessage('Error loading prices', 'error');
        }
    }

    async function loadMakingCharges() {
        try {
            const response = await fetch('/api/making-charges');
            if (!response.ok) throw new Error('Failed to load making charges');
            const makingCharges = await response.json();

            for (const [key, value] of Object.entries(makingCharges)) {
                const element = document.getElementById(`making-${key}`);
                if (element) {
                    element.value = value;
                }
            }
        } catch (err) {
            console.error('Error loading making charges:', err);
            // Don't set defaults - leave fields empty if DB fetch fails
        }
    }

    async function updatePrices() {
        const prices = {
            "9KT": parseFloat(document.getElementById('9KT').value),
            "10KT": parseFloat(document.getElementById('10KT').value),
            "14KT": parseFloat(document.getElementById('14KT').value),
            "18KT": parseFloat(document.getElementById('18KT').value),
            "22KT": parseFloat(document.getElementById('22KT').value),
            "24KT": parseFloat(document.getElementById('24KT').value),
            "Silver": parseFloat(document.getElementById('Silver').value),
            "Platinum": parseFloat(document.getElementById('Platinum').value)
        };

        // Validate inputs
        for (const [key, value] of Object.entries(prices)) {
            if (isNaN(value) || value < 0) {
                showMessage(`Please enter a valid price for ${key}`, 'error');
                return;
            }
        }

        showLoading(); // Show spinner
        try {
            const response = await fetch('/api/prices', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(prices)
            });

            if (!response.ok) throw new Error('Failed to update prices');
            const result = await response.json();
            showNotification('Prices updated successfully!'); // Show bottom-right notification
        } catch (err) {
            showMessage('Error updating prices', 'error');
        } finally {
            hideLoading(); // Hide spinner
        }
    }

    async function updateMakingCharges() {
        const makingCharges = {
            "9KT": parseFloat(document.getElementById('making-9KT').value),
            "10KT": parseFloat(document.getElementById('making-10KT').value),
            "14KT": parseFloat(document.getElementById('making-14KT').value),
            "18KT": parseFloat(document.getElementById('making-18KT').value),
            "22KT": parseFloat(document.getElementById('making-22KT').value),
            "24KT": parseFloat(document.getElementById('making-24KT').value),
            "Silver": parseFloat(document.getElementById('making-Silver').value),
            "Platinum": parseFloat(document.getElementById('making-Platinum').value)
        };

        // Validate inputs
        for (const [key, value] of Object.entries(makingCharges)) {
            if (isNaN(value) || value < 0) {
                showMessage(`Please enter a valid making charge for ${key}`, 'error');
                return;
            }
        }

        showLoading(); // Show spinner
        try {
            const response = await fetch('/api/making-charges', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(makingCharges)
            });

            if (!response.ok) throw new Error('Failed to update making charges');
            const result = await response.json();
            showNotification('Making charges updated successfully!'); // Show bottom-right notification
        } catch (err) {
            showMessage('Error updating making charges', 'error');
        } finally {
            hideLoading(); // Hide spinner
        }
    }

    // Combined update function for both prices and making charges
    async function updateAll() {
        showLoading(); // Show spinner
        let hasError = false;
        let errorMessage = '';

        // First, update metal prices
        const prices = {
            "9KT": parseFloat(document.getElementById('9KT').value),
            "10KT": parseFloat(document.getElementById('10KT').value),
            "14KT": parseFloat(document.getElementById('14KT').value),
            "18KT": parseFloat(document.getElementById('18KT').value),
            "22KT": parseFloat(document.getElementById('22KT').value),
            "24KT": parseFloat(document.getElementById('24KT').value),
            "Silver": parseFloat(document.getElementById('Silver').value),
            "Platinum": parseFloat(document.getElementById('Platinum').value)
        };

        // Validate price inputs
        for (const [key, value] of Object.entries(prices)) {
            if (isNaN(value) || value < 0) {
                hideLoading();
                showMessage(`Please enter a valid price for ${key}`, 'error');
                return;
            }
        }

        try {
            const pricesResponse = await fetch('/api/prices', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(prices)
            });
            if (!pricesResponse.ok) throw new Error('Failed to update prices');
        } catch (err) {
            hasError = true;
            errorMessage = 'Error updating prices';
        }

        // Then, update making charges
        const makingCharges = {
            "9KT": parseFloat(document.getElementById('making-9KT').value),
            "10KT": parseFloat(document.getElementById('making-10KT').value),
            "14KT": parseFloat(document.getElementById('making-14KT').value),
            "18KT": parseFloat(document.getElementById('making-18KT').value),
            "22KT": parseFloat(document.getElementById('making-22KT').value),
            "24KT": parseFloat(document.getElementById('making-24KT').value),
            "Silver": parseFloat(document.getElementById('making-Silver').value),
            "Platinum": parseFloat(document.getElementById('making-Platinum').value)
        };

        // Validate making charges inputs
        for (const [key, value] of Object.entries(makingCharges)) {
            if (isNaN(value) || value < 0) {
                hideLoading();
                showMessage(`Please enter a valid making charge for ${key}`, 'error');
                return;
            }
        }

        try {
            const makingChargesResponse = await fetch('/api/making-charges', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(makingCharges)
            });
            if (!makingChargesResponse.ok) throw new Error('Failed to update making charges');
        } catch (err) {
            hasError = true;
            errorMessage = errorMessage || 'Error updating making charges';
        }

        hideLoading(); // Hide spinner

        if (hasError) {
            showMessage(errorMessage, 'error');
        } else {
            showNotification('All prices and making charges updated successfully!');
        }
    }

    function showMessage(text, type) {
        const messageEl = document.getElementById('message');
        messageEl.textContent = text;
        messageEl.style.color = type === 'success' ? '#28a745' : '#dc3545';
    }

    function showNotification(text) {
        // Create notification element
        const notification = document.createElement('div');
        notification.className = 'notification';
        notification.textContent = text;

        // Append to body
        document.body.appendChild(notification);

        // Trigger fade-in
        setTimeout(() => {
            notification.classList.add('show');
        }, 100); // Small delay to allow CSS transition

        // Remove after 3 seconds
        setTimeout(() => {
            notification.classList.remove('show');
            setTimeout(() => {
                notification.remove();
            }, 300); // Match transition duration
        }, 3000);
    }

    // Auto-calculate KT prices based on 24KT
    function calculateKTPrices() {
        const kt24Price = parseFloat(document.getElementById('24KT').value);
        
        if (!isNaN(kt24Price) && kt24Price > 0) {
            // Percentages for each KT relative to 24KT
            const percentages = {
                "22KT": 0.92,
                "18KT": 0.76,
                "14KT": 0.62,
                "10KT": 0.41,
                "9KT": 0.41
            };
            
            for (const [kt, percentage] of Object.entries(percentages)) {
                const element = document.getElementById(kt);
                if (element) {
                    element.value = (kt24Price * percentage).toFixed(2);
                }
            }
        }
    }

    // Add event listener to 24KT input for auto-calculation
    document.getElementById('24KT').addEventListener('input', calculateKTPrices);

    // Expose functions to global scope for button onclick
    window.updatePrices = updatePrices;
    window.updateMakingCharges = updateMakingCharges;
    window.updateAll = updateAll;

    // Load prices and making charges when page loads
    loadPrices();
    loadMakingCharges();
});
