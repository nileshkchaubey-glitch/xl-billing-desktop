use reqwest::{
    header::{HeaderMap, ACCEPT_ENCODING, CACHE_CONTROL, CONTENT_ENCODING},
    redirect::Policy,
    Client, Response,
};
use std::time::Duration;
use url::Url;

#[cfg(all(test, windows, feature = "desktop", feature = "test-support"))]
mod controlled_https;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum FetchError {
    Unavailable,
    InvalidResponse,
}

pub(super) async fn get(url: Url, timeout: Duration) -> Result<Response, FetchError> {
    let builder = Client::builder()
        .https_only(true)
        .no_proxy()
        .no_gzip()
        .no_brotli()
        .no_deflate()
        .no_zstd()
        .redirect(Policy::none())
        .retry(reqwest::retry::never())
        .connect_timeout(Duration::from_secs(3))
        .timeout(timeout);
    #[cfg(all(test, windows, feature = "desktop", feature = "test-support"))]
    let builder = controlled_https::configure(builder, &url);
    let client = builder.build().map_err(|_| FetchError::Unavailable)?;
    let result = client
        .get(url)
        .header(CACHE_CONTROL, "no-cache, no-store")
        .header(ACCEPT_ENCODING, "identity")
        .send()
        .await;
    #[cfg(all(test, windows, feature = "desktop", feature = "test-support"))]
    if let Err(error) = &result {
        controlled_https::report(error);
    }
    result.map_err(|_| FetchError::Unavailable)
}

pub(super) async fn read_no_store(
    mut response: Response,
    limit: usize,
) -> Result<Vec<u8>, FetchError> {
    validate_headers(response.headers(), response.content_length(), limit)?;
    let mut body = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| FetchError::Unavailable)?
    {
        append_chunk(&mut body, &chunk, limit)?;
    }
    Ok(body)
}

fn validate_headers(
    headers: &HeaderMap,
    length: Option<u64>,
    limit: usize,
) -> Result<(), FetchError> {
    let no_store = headers
        .get_all(CACHE_CONTROL)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(','))
        .any(|directive| directive.trim().eq_ignore_ascii_case("no-store"));
    let identity_encoding = headers.get_all(CONTENT_ENCODING).iter().all(|value| {
        value
            .to_str()
            .is_ok_and(|value| value.trim().eq_ignore_ascii_case("identity"))
    });
    if !no_store || !identity_encoding || length.is_some_and(|length| length > limit as u64) {
        return Err(FetchError::InvalidResponse);
    }
    Ok(())
}

pub(super) fn append_chunk(
    body: &mut Vec<u8>,
    chunk: &[u8],
    limit: usize,
) -> Result<(), FetchError> {
    if chunk.len() > limit.saturating_sub(body.len()) {
        return Err(FetchError::InvalidResponse);
    }
    body.extend_from_slice(chunk);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn requires_no_store_and_rejects_oversized_declared_body() {
        let mut headers = HeaderMap::new();
        headers.insert(
            CACHE_CONTROL,
            "private, max-age=0, x-no-store".parse().unwrap(),
        );
        assert_eq!(
            validate_headers(&headers, Some(4), 4),
            Err(FetchError::InvalidResponse)
        );
        headers.append(CACHE_CONTROL, "No-Store".parse().unwrap());
        assert_eq!(validate_headers(&headers, Some(4), 4), Ok(()));
        assert_eq!(validate_headers(&headers, None, 4), Ok(()));
        assert_eq!(
            validate_headers(&headers, Some(5), 4),
            Err(FetchError::InvalidResponse)
        );
    }

    #[test]
    fn rejects_encoded_response_even_when_no_store_is_present() {
        let mut headers = HeaderMap::new();
        headers.insert(CACHE_CONTROL, "no-store".parse().unwrap());
        headers.insert(CONTENT_ENCODING, "gzip".parse().unwrap());
        assert_eq!(
            validate_headers(&headers, None, 4),
            Err(FetchError::InvalidResponse)
        );
        headers.insert(CONTENT_ENCODING, "identity".parse().unwrap());
        assert_eq!(validate_headers(&headers, None, 4), Ok(()));
    }

    #[test]
    fn checks_the_cumulative_limit_before_buffering_each_chunk() {
        let mut body = Vec::new();
        append_chunk(&mut body, b"12", 4).unwrap();
        append_chunk(&mut body, b"34", 4).unwrap();
        assert_eq!(
            append_chunk(&mut body, b"5", 4),
            Err(FetchError::InvalidResponse)
        );
        assert_eq!(body, b"1234");
    }
}
