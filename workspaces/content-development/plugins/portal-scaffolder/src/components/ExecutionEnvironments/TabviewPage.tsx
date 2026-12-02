import { Navigate, useLocation } from 'react-router-dom';

/** Keep the old EE catalog URL working while the page now lives in Content Management. */
export const EETabs = () => {
  const { search, hash } = useLocation();
  return (
    <Navigate
      to={{ pathname: '/content/ee/definitions', search, hash }}
      replace
    />
  );
};
