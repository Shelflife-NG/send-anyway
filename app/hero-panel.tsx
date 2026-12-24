import { LogoMark } from "./site";

export default function HeroPanel() {
  return (
    <div className="hero-product">
      <div className="send-card product-card">
        <div className="product-head">
          <span className="product-brand"><LogoMark /> Example transfer</span>
        </div>
        <div className="product-amount">
          <span>Amount sent</span>
          <div><b className="num">40.00</b><em>USDC</em></div>
        </div>
        <div className="product-receiver">
          <span className="product-avatar" aria-hidden="true">A</span>
          <span><b>Ada</b><small>ada@example.com</small></span>
          <span className="badge b-waiting">Waiting for recipient</span>
        </div>
        <div className="send-rows product-rows">
          <div><span>Claim window</span><b>7 days</b></div>
          <div><span>After expiry</span><b>Sender can reclaim</b></div>
        </div>
      </div>
    </div>
  );
}
