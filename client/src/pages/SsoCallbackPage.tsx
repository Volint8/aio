import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { apiErrorText, type ApiError } from '../types';

export default function SsoCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { completeSsoLogin } = useAuth();
  const [error, setError] = useState("");
  // A sign-on token is for one exchange; React runs effects twice in development.
  const exchangedToken = useRef<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function exchangeToken() {
      const token = searchParams.get("token");

      if (!token) {
        if (isMounted) {
          setError("Missing SSO token.");
        }
        return;
      }

      if (exchangedToken.current === token) return;
      exchangedToken.current = token;

      try {
        await completeSsoLogin(token);
        navigate("/home", { replace: true });
      } catch (caught) {
        const exchangeError = caught as ApiError;
        if (!isMounted) {
          return;
        }

        setError(
          apiErrorText(exchangeError) ||
            exchangeError?.message ||
            "Unable to complete SSO sign in.",
        );
      }
    }

    void exchangeToken();

    return () => {
      isMounted = false;
    };
  }, [completeSsoLogin, navigate, searchParams]);

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#EEF4F4",
        padding: "24px",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "420px",
          background: "#ffffff",
          border: "1px solid #D3E0E1",
          borderRadius: "20px",
          padding: "32px",
          textAlign: "center",
          boxShadow: "0 20px 45px rgba(23, 59, 69, 0.08)",
        }}
      >
        <h1 style={{ margin: 0, fontSize: "1.75rem", color: "#173B45" }}>
          Signing you in
        </h1>
        <p
          style={{ margin: "12px 0 0", color: "#4D6870", fontSize: "0.95rem" }}
        >
          We&apos;re connecting your Volint Suite session to Apraizal.
        </p>
        <div
          style={{
            marginTop: "24px",
            borderRadius: "12px",
            padding: "14px 16px",
            background: error ? "#F7E0DC" : "#F4F8F8",
            border: error ? "1px solid #e0a39b" : "1px solid #D3E0E1",
            color: error ? "#A8362C" : "#4D6870",
            fontSize: "0.95rem",
          }}
        >
          {error || "Please wait..."}
        </div>
      </div>
    </div>
  );
}
