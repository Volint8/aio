import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { verifyPaymentPublic } from '../services/paymentService';
import { apiErrorText, type ApiError } from '../types';

const PaymentCallback: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const reference = new URLSearchParams(location.search).get('reference');
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(reference ? 'loading' : 'error');
  const [message, setMessage] = useState(reference ? '' : 'No payment reference found');

  useEffect(() => {
    const ref = reference;
    if (!ref) return;

    const verifyPayment = async () => {
      try {
        const result = await verifyPaymentPublic(ref);
        
        if (result.success) {
          setStatus('success');
          setMessage('Payment successful! Your subscription has been activated.');
          
          // Redirect to subscription page after 3 seconds
          setTimeout(() => {
            navigate('/subscription');
          }, 3000);
        } else {
          setStatus('error');
          setMessage('Payment verification failed. Please contact support.');
        }
      } catch (caught) {
        const err = caught as ApiError;
        console.error('Payment verification error:', err);
        setStatus('error');
        setMessage(apiErrorText(err) || 'Payment verification failed. Please contact support.');
      }
    };

    verifyPayment();
  }, [reference, navigate]);

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '100vh',
      background: '#F4F8F8',
      padding: '24px',
    }}>
      <div style={{
        background: 'white',
        padding: '48px',
        borderRadius: '16px',
        boxShadow: '0 4px 24px rgba(0,0,0,0.1)',
        maxWidth: '400px',
        width: '100%',
        textAlign: 'center',
      }}>
        {status === 'loading' && (
          <>
            <div style={{
              width: '64px',
              height: '64px',
              border: '6px solid #D3E0E1',
              borderTopColor: '#2E6F6C',
              borderRadius: '50%',
              animation: 'spin 1s linear infinite',
              margin: '0 auto 24px',
            }} />
            <h2 style={{ fontSize: '20px', fontWeight: 600, color: '#173B45', marginBottom: '8px' }}>
              Verifying Payment
            </h2>
            <p style={{ fontSize: '14px', color: '#4D6870' }}>
              Please wait while we confirm your payment...
            </p>
            {reference && (
              <p style={{ fontSize: '12px', color: '#71898D', marginTop: '16px' }}>
                Reference: {reference}
              </p>
            )}
          </>
        )}

        {status === 'success' && (
          <>
            <div style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              background: '#FBE9DA',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 24px',
            }}>
              <svg
                width="32"
                height="32"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#9A4B17"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            </div>
            <h2 style={{ fontSize: '20px', fontWeight: 600, color: '#173B45', marginBottom: '8px' }}>
              Payment Successful!
            </h2>
            <p style={{ fontSize: '14px', color: '#4D6870', marginBottom: '24px' }}>
              {message}
            </p>
            <p style={{ fontSize: '13px', color: '#9A4B17', fontWeight: 500 }}>
              Redirecting to subscription page...
            </p>
            <button
              onClick={() => navigate('/subscription')}
              style={{
                marginTop: '24px',
                padding: '12px 32px',
                borderRadius: '8px',
                border: 'none',
                background: '#2E6F6C',
                color: 'white',
                fontSize: '14px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Go to Subscription
            </button>
          </>
        )}

        {status === 'error' && (
          <>
            <div style={{
              width: '64px',
              height: '64px',
              borderRadius: '50%',
              background: '#F7E0DC',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 24px',
            }}>
              <svg
                width="32"
                height="32"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#A8362C"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="12" y1="8" x2="12" y2="12"></line>
                <line x1="12" y1="16" x2="12.01" y2="16"></line>
              </svg>
            </div>
            <h2 style={{ fontSize: '20px', fontWeight: 600, color: '#173B45', marginBottom: '8px' }}>
              Payment Failed
            </h2>
            <p style={{ fontSize: '14px', color: '#4D6870', marginBottom: '24px' }}>
              {message}
            </p>
            <div style={{ display: 'flex', gap: '12px' }}>
              <button
                onClick={() => navigate('/subscription')}
                style={{
                  flex: 1,
                  padding: '12px',
                  borderRadius: '8px',
                  border: '1px solid #71898D',
                  background: 'white',
                  color: '#2F525B',
                  fontSize: '14px',
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                Back to Subscription
              </button>
              <button
                onClick={() => window.location.reload()}
                style={{
                  flex: 1,
                  padding: '12px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#2E6F6C',
                  color: 'white',
                  fontSize: '14px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Try Again
              </button>
            </div>
          </>
        )}
      </div>

      <style>
        {`
          @keyframes spin {
            to { transform: rotate(360deg); }
          }
        `}
      </style>
    </div>
  );
};

export default PaymentCallback;
