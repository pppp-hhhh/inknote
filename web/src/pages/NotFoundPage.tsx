import { Link } from 'react-router-dom';
import { BrandMark } from '../App';

export default function NotFoundPage() {
  return (
    <div className="notfound-page">
      <BrandMark />
      <div className="notfound-code">404</div>
      <h1>这一页还没被写进笔记里</h1>
      <p>你访问的页面不存在，可能链接已失效或输入有误。</p>
      <Link to="/" className="btn btn-primary">
        回到墨记首页
      </Link>
    </div>
  );
}
