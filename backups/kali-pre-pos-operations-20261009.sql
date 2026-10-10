--
-- PostgreSQL database dump
--

\restrict 7eCydNWzAMPuglU2t9TKetZEQ05IKHwgiRgmQGRf6mdDFuhP3icVpyvgYeTmpoL

-- Dumped from database version 17.11
-- Dumped by pg_dump version 17.11

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: admin_actions; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.admin_actions (
    id integer NOT NULL,
    user_id integer,
    method character varying(10) NOT NULL,
    path character varying(300) NOT NULL,
    status_code integer NOT NULL,
    source character varying(40),
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.admin_actions OWNER TO kali;

--
-- Name: admin_actions_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.admin_actions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.admin_actions_id_seq OWNER TO kali;

--
-- Name: admin_actions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.admin_actions_id_seq OWNED BY public.admin_actions.id;


--
-- Name: ai_tryons; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.ai_tryons (
    id integer NOT NULL,
    token character varying(40) NOT NULL,
    user_id integer,
    visitor character varying(100),
    product_id integer NOT NULL,
    variant_id integer,
    status character varying(20) NOT NULL,
    result_url character varying(500),
    error character varying(300),
    provider_id character varying(80),
    credits integer NOT NULL,
    created_at timestamp with time zone NOT NULL,
    finished_at timestamp with time zone
);


ALTER TABLE public.ai_tryons OWNER TO kali;

--
-- Name: ai_tryons_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.ai_tryons_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.ai_tryons_id_seq OWNER TO kali;

--
-- Name: ai_tryons_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.ai_tryons_id_seq OWNED BY public.ai_tryons.id;


--
-- Name: alembic_version; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.alembic_version (
    version_num character varying(32) NOT NULL
);


ALTER TABLE public.alembic_version OWNER TO kali;

--
-- Name: analytics_events; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.analytics_events (
    id integer NOT NULL,
    name character varying(60) NOT NULL,
    anonymous_id character varying(64),
    session_id character varying(64),
    user_id integer,
    platform character varying(20) NOT NULL,
    path character varying(300),
    product_id integer,
    order_number character varying(40),
    value_cents integer,
    props json NOT NULL,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.analytics_events OWNER TO kali;

--
-- Name: analytics_events_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.analytics_events_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.analytics_events_id_seq OWNER TO kali;

--
-- Name: analytics_events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.analytics_events_id_seq OWNED BY public.analytics_events.id;


--
-- Name: announcements; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.announcements (
    id integer NOT NULL,
    slug character varying(120) NOT NULL,
    placement character varying(30) NOT NULL,
    text character varying(240) NOT NULL,
    route character varying(300),
    bg_hex character varying(9) NOT NULL,
    text_hex character varying(9) NOT NULL,
    accent_hex character varying(9) NOT NULL,
    sort integer NOT NULL,
    active boolean NOT NULL,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    updated_at timestamp with time zone NOT NULL
);


ALTER TABLE public.announcements OWNER TO kali;

--
-- Name: announcements_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.announcements_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.announcements_id_seq OWNER TO kali;

--
-- Name: announcements_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.announcements_id_seq OWNED BY public.announcements.id;


--
-- Name: app_settings; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.app_settings (
    id integer NOT NULL,
    key character varying(80) NOT NULL,
    value json,
    "group" character varying(40) NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


ALTER TABLE public.app_settings OWNER TO kali;

--
-- Name: app_settings_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.app_settings_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.app_settings_id_seq OWNER TO kali;

--
-- Name: app_settings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.app_settings_id_seq OWNED BY public.app_settings.id;


--
-- Name: auth_batches; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.auth_batches (
    id integer NOT NULL,
    product_id integer NOT NULL,
    variant_id integer,
    batch_code character varying(40) NOT NULL,
    manufactured_on date,
    expires_on date,
    note character varying(300),
    status character varying(20) NOT NULL,
    created_by integer,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.auth_batches OWNER TO kali;

--
-- Name: auth_batches_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.auth_batches_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.auth_batches_id_seq OWNER TO kali;

--
-- Name: auth_batches_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.auth_batches_id_seq OWNED BY public.auth_batches.id;


--
-- Name: auth_codes; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.auth_codes (
    id integer NOT NULL,
    code character varying(20) NOT NULL,
    batch_id integer NOT NULL,
    status character varying(20) NOT NULL,
    scan_count integer NOT NULL,
    first_scanned_at timestamp with time zone,
    last_scanned_at timestamp with time zone,
    registered_user_id integer,
    registered_at timestamp with time zone,
    opened_on date
);


ALTER TABLE public.auth_codes OWNER TO kali;

--
-- Name: auth_codes_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.auth_codes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.auth_codes_id_seq OWNER TO kali;

--
-- Name: auth_codes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.auth_codes_id_seq OWNED BY public.auth_codes.id;


--
-- Name: auth_scans; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.auth_scans (
    id integer NOT NULL,
    code_id integer,
    raw_code character varying(40) NOT NULL,
    visitor character varying(100),
    user_id integer,
    result character varying(20) NOT NULL,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.auth_scans OWNER TO kali;

--
-- Name: auth_scans_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.auth_scans_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.auth_scans_id_seq OWNER TO kali;

--
-- Name: auth_scans_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.auth_scans_id_seq OWNED BY public.auth_scans.id;


--
-- Name: banners; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.banners (
    id integer NOT NULL,
    slug character varying(120) NOT NULL,
    placement character varying(30) NOT NULL,
    eyebrow character varying(120),
    headline character varying(200) NOT NULL,
    subhead character varying(400),
    cta_label character varying(60),
    cta_route character varying(300),
    cta_label_2 character varying(60),
    cta_route_2 character varying(300),
    duration_ms integer NOT NULL,
    bg_hex character varying(9) NOT NULL,
    text_hex character varying(9) NOT NULL,
    accent_hex character varying(9) NOT NULL,
    image_url character varying(500),
    blurhash character varying(120),
    tone character varying(40),
    shape character varying(40),
    sort integer NOT NULL,
    active boolean NOT NULL,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    updated_at timestamp with time zone NOT NULL
);


ALTER TABLE public.banners OWNER TO kali;

--
-- Name: banners_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.banners_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.banners_id_seq OWNER TO kali;

--
-- Name: banners_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.banners_id_seq OWNED BY public.banners.id;


--
-- Name: branches; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.branches (
    id integer NOT NULL,
    code character varying(40) NOT NULL,
    name character varying(120) NOT NULL,
    address character varying(300),
    active boolean NOT NULL,
    is_online_source boolean NOT NULL,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.branches OWNER TO kali;

--
-- Name: branches_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.branches_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.branches_id_seq OWNER TO kali;

--
-- Name: branches_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.branches_id_seq OWNED BY public.branches.id;


--
-- Name: brands; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.brands (
    id integer NOT NULL,
    slug character varying(120) NOT NULL,
    name character varying(120) NOT NULL,
    tagline character varying(200),
    story text,
    logo_url character varying(500),
    origin character varying(80),
    website character varying(300),
    is_own boolean NOT NULL,
    bg_hex character varying(9) NOT NULL,
    text_hex character varying(9) NOT NULL,
    accent_hex character varying(9) NOT NULL,
    image_url character varying(500),
    blurhash character varying(120),
    tone character varying(40),
    shape character varying(40),
    sort integer NOT NULL,
    active boolean NOT NULL,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    updated_at timestamp with time zone NOT NULL
);


ALTER TABLE public.brands OWNER TO kali;

--
-- Name: brands_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.brands_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.brands_id_seq OWNER TO kali;

--
-- Name: brands_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.brands_id_seq OWNED BY public.brands.id;


--
-- Name: cart_adjustments; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.cart_adjustments (
    id integer NOT NULL,
    cart_key character varying(100) NOT NULL,
    discount_code_id integer,
    gift_card_id integer,
    points integer NOT NULL
);


ALTER TABLE public.cart_adjustments OWNER TO kali;

--
-- Name: cart_adjustments_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.cart_adjustments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.cart_adjustments_id_seq OWNER TO kali;

--
-- Name: cart_adjustments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.cart_adjustments_id_seq OWNED BY public.cart_adjustments.id;


--
-- Name: cart_items; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.cart_items (
    id integer NOT NULL,
    cart_key character varying(100) NOT NULL,
    product_id integer NOT NULL,
    variant_id integer,
    shade character varying(80) NOT NULL,
    quantity integer NOT NULL,
    meta json
);


ALTER TABLE public.cart_items OWNER TO kali;

--
-- Name: cart_items_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.cart_items_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.cart_items_id_seq OWNER TO kali;

--
-- Name: cart_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.cart_items_id_seq OWNED BY public.cart_items.id;


--
-- Name: cart_meta; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.cart_meta (
    id integer NOT NULL,
    cart_key character varying(100) NOT NULL,
    email character varying(255),
    user_id integer,
    updated_at timestamp with time zone NOT NULL,
    reminders_sent integer NOT NULL,
    last_reminded_at timestamp with time zone,
    recovered_at timestamp with time zone,
    restore_token character varying(64) NOT NULL,
    opted_out boolean NOT NULL
);


ALTER TABLE public.cart_meta OWNER TO kali;

--
-- Name: cart_meta_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.cart_meta_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.cart_meta_id_seq OWNER TO kali;

--
-- Name: cart_meta_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.cart_meta_id_seq OWNED BY public.cart_meta.id;


--
-- Name: categories; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.categories (
    id integer NOT NULL,
    slug character varying(120) NOT NULL,
    name character varying(80) NOT NULL,
    tagline character varying(200),
    cta_label character varying(60),
    route character varying(300),
    bg_hex character varying(9) NOT NULL,
    text_hex character varying(9) NOT NULL,
    accent_hex character varying(9) NOT NULL,
    image_url character varying(500),
    blurhash character varying(120),
    tone character varying(40),
    shape character varying(40),
    sort integer NOT NULL,
    active boolean NOT NULL,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    updated_at timestamp with time zone NOT NULL
);


ALTER TABLE public.categories OWNER TO kali;

--
-- Name: categories_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.categories_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.categories_id_seq OWNER TO kali;

--
-- Name: categories_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.categories_id_seq OWNED BY public.categories.id;


--
-- Name: contact_messages; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.contact_messages (
    id integer NOT NULL,
    name character varying(120) NOT NULL,
    email character varying(255) NOT NULL,
    subject character varying(100) NOT NULL,
    message text NOT NULL,
    status character varying(30) NOT NULL,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.contact_messages OWNER TO kali;

--
-- Name: contact_messages_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.contact_messages_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.contact_messages_id_seq OWNER TO kali;

--
-- Name: contact_messages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.contact_messages_id_seq OWNED BY public.contact_messages.id;


--
-- Name: content_pages; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.content_pages (
    id integer NOT NULL,
    slug character varying(160) NOT NULL,
    eyebrow character varying(160),
    title character varying(240) NOT NULL,
    intro character varying(600),
    body text,
    sections json NOT NULL,
    bg_hex character varying(9) NOT NULL,
    text_hex character varying(9) NOT NULL,
    accent_hex character varying(9) NOT NULL,
    image_url character varying(500),
    blurhash character varying(120),
    tone character varying(40),
    shape character varying(40),
    sort integer NOT NULL,
    active boolean NOT NULL,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    updated_at timestamp with time zone NOT NULL
);


ALTER TABLE public.content_pages OWNER TO kali;

--
-- Name: content_pages_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.content_pages_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.content_pages_id_seq OWNER TO kali;

--
-- Name: content_pages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.content_pages_id_seq OWNED BY public.content_pages.id;


--
-- Name: device_tokens; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.device_tokens (
    id integer NOT NULL,
    token character varying(200) NOT NULL,
    user_id integer,
    platform character varying(20) NOT NULL,
    active boolean NOT NULL,
    created_at timestamp with time zone NOT NULL,
    last_seen_at timestamp with time zone NOT NULL
);


ALTER TABLE public.device_tokens OWNER TO kali;

--
-- Name: device_tokens_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.device_tokens_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.device_tokens_id_seq OWNER TO kali;

--
-- Name: device_tokens_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.device_tokens_id_seq OWNED BY public.device_tokens.id;


--
-- Name: discount_codes; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.discount_codes (
    id integer NOT NULL,
    code character varying(40) NOT NULL,
    description character varying(200),
    kind character varying(20) NOT NULL,
    value integer NOT NULL,
    min_subtotal_cents integer NOT NULL,
    category character varying(40),
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    usage_limit integer,
    per_customer_limit integer,
    used_count integer NOT NULL,
    active boolean NOT NULL,
    created_at timestamp with time zone NOT NULL,
    product_ids json,
    owner_email character varying(255),
    source_order_id integer
);


ALTER TABLE public.discount_codes OWNER TO kali;

--
-- Name: discount_codes_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.discount_codes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.discount_codes_id_seq OWNER TO kali;

--
-- Name: discount_codes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.discount_codes_id_seq OWNED BY public.discount_codes.id;


--
-- Name: discount_redemptions; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.discount_redemptions (
    id integer NOT NULL,
    discount_code_id integer NOT NULL,
    order_id integer NOT NULL,
    email character varying(255) NOT NULL,
    amount_cents integer NOT NULL,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.discount_redemptions OWNER TO kali;

--
-- Name: discount_redemptions_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.discount_redemptions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.discount_redemptions_id_seq OWNER TO kali;

--
-- Name: discount_redemptions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.discount_redemptions_id_seq OWNED BY public.discount_redemptions.id;


--
-- Name: faq_entries; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.faq_entries (
    id integer NOT NULL,
    slug character varying(160) NOT NULL,
    question character varying(300) NOT NULL,
    answer text NOT NULL,
    topic character varying(60) NOT NULL,
    sort integer NOT NULL,
    active boolean NOT NULL,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    updated_at timestamp with time zone NOT NULL
);


ALTER TABLE public.faq_entries OWNER TO kali;

--
-- Name: faq_entries_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.faq_entries_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.faq_entries_id_seq OWNER TO kali;

--
-- Name: faq_entries_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.faq_entries_id_seq OWNED BY public.faq_entries.id;


--
-- Name: gift_card_transactions; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.gift_card_transactions (
    id integer NOT NULL,
    gift_card_id integer NOT NULL,
    order_id integer,
    amount_cents integer NOT NULL,
    note character varying(200),
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.gift_card_transactions OWNER TO kali;

--
-- Name: gift_card_transactions_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.gift_card_transactions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.gift_card_transactions_id_seq OWNER TO kali;

--
-- Name: gift_card_transactions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.gift_card_transactions_id_seq OWNED BY public.gift_card_transactions.id;


--
-- Name: gift_cards; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.gift_cards (
    id integer NOT NULL,
    code character varying(40) NOT NULL,
    initial_cents integer NOT NULL,
    balance_cents integer NOT NULL,
    recipient_email character varying(255),
    note character varying(300),
    expires_at timestamp with time zone,
    active boolean NOT NULL,
    created_at timestamp with time zone NOT NULL,
    format character varying(20) DEFAULT 'admin'::character varying NOT NULL,
    order_id integer,
    purchaser_email character varying(255),
    recipient_name character varying(120),
    sender_name character varying(120),
    message character varying(500),
    delivered_at timestamp with time zone
);


ALTER TABLE public.gift_cards OWNER TO kali;

--
-- Name: gift_cards_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.gift_cards_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.gift_cards_id_seq OWNER TO kali;

--
-- Name: gift_cards_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.gift_cards_id_seq OWNED BY public.gift_cards.id;


--
-- Name: google_browser_sessions; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.google_browser_sessions (
    id character varying(64) NOT NULL,
    device_challenge character varying(43) NOT NULL,
    oauth_verifier character varying(128) NOT NULL,
    nonce character varying(64) NOT NULL,
    expires_at integer NOT NULL,
    phase character varying(16) NOT NULL,
    handoff_hash character varying(64),
    claims json,
    referral_code character varying(20),
    callback_origin character varying(255)
);


ALTER TABLE public.google_browser_sessions OWNER TO kali;

--
-- Name: inventory_levels; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.inventory_levels (
    id integer NOT NULL,
    variant_id integer NOT NULL,
    branch_id integer NOT NULL,
    quantity integer NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT inventory_nonnegative CHECK ((quantity >= 0))
);


ALTER TABLE public.inventory_levels OWNER TO kali;

--
-- Name: inventory_levels_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.inventory_levels_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.inventory_levels_id_seq OWNER TO kali;

--
-- Name: inventory_levels_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.inventory_levels_id_seq OWNED BY public.inventory_levels.id;


--
-- Name: inventory_movements; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.inventory_movements (
    id integer NOT NULL,
    variant_id integer NOT NULL,
    branch_id integer NOT NULL,
    actor_id integer,
    delta integer NOT NULL,
    quantity_after integer NOT NULL,
    reason character varying(40) NOT NULL,
    reference character varying(100),
    note character varying(300),
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.inventory_movements OWNER TO kali;

--
-- Name: inventory_movements_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.inventory_movements_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.inventory_movements_id_seq OWNER TO kali;

--
-- Name: inventory_movements_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.inventory_movements_id_seq OWNED BY public.inventory_movements.id;


--
-- Name: journal_articles; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.journal_articles (
    id integer NOT NULL,
    slug character varying(160) NOT NULL,
    tag character varying(80),
    title character varying(240) NOT NULL,
    excerpt character varying(500),
    body text,
    author character varying(120),
    read_minutes integer NOT NULL,
    published_at timestamp with time zone,
    is_feature boolean NOT NULL,
    bg_hex character varying(9) NOT NULL,
    text_hex character varying(9) NOT NULL,
    accent_hex character varying(9) NOT NULL,
    image_url character varying(500),
    blurhash character varying(120),
    tone character varying(40),
    shape character varying(40),
    sort integer NOT NULL,
    active boolean NOT NULL,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    updated_at timestamp with time zone NOT NULL
);


ALTER TABLE public.journal_articles OWNER TO kali;

--
-- Name: journal_articles_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.journal_articles_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.journal_articles_id_seq OWNER TO kali;

--
-- Name: journal_articles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.journal_articles_id_seq OWNED BY public.journal_articles.id;


--
-- Name: media_assets; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.media_assets (
    id integer NOT NULL,
    url character varying(500) NOT NULL,
    filename character varying(200) NOT NULL,
    content_type character varying(60) NOT NULL,
    size_bytes integer NOT NULL,
    width integer,
    height integer,
    blurhash character varying(120),
    alt character varying(200),
    uploaded_by integer,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.media_assets OWNER TO kali;

--
-- Name: media_assets_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.media_assets_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.media_assets_id_seq OWNER TO kali;

--
-- Name: media_assets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.media_assets_id_seq OWNED BY public.media_assets.id;


--
-- Name: memberships; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.memberships (
    id integer NOT NULL,
    user_id integer NOT NULL,
    status character varying(20) NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    order_id integer,
    price_cents integer NOT NULL,
    source character varying(20) NOT NULL,
    note character varying(300),
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.memberships OWNER TO kali;

--
-- Name: memberships_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.memberships_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.memberships_id_seq OWNER TO kali;

--
-- Name: memberships_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.memberships_id_seq OWNED BY public.memberships.id;


--
-- Name: newsletter_subscribers; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.newsletter_subscribers (
    id integer NOT NULL,
    email character varying(255) NOT NULL,
    active boolean NOT NULL,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.newsletter_subscribers OWNER TO kali;

--
-- Name: newsletter_subscribers_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.newsletter_subscribers_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.newsletter_subscribers_id_seq OWNER TO kali;

--
-- Name: newsletter_subscribers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.newsletter_subscribers_id_seq OWNED BY public.newsletter_subscribers.id;


--
-- Name: notification_reads; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.notification_reads (
    id integer NOT NULL,
    user_id integer NOT NULL,
    notification_id integer NOT NULL
);


ALTER TABLE public.notification_reads OWNER TO kali;

--
-- Name: notification_reads_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.notification_reads_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.notification_reads_id_seq OWNER TO kali;

--
-- Name: notification_reads_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.notification_reads_id_seq OWNED BY public.notification_reads.id;


--
-- Name: offers; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.offers (
    id integer NOT NULL,
    announced_at timestamp with time zone,
    slug character varying(120) NOT NULL,
    badge character varying(60),
    title character varying(200) NOT NULL,
    description character varying(400),
    discount_type character varying(20) NOT NULL,
    discount_value double precision NOT NULL,
    code character varying(40),
    terms character varying(400),
    target_route character varying(300),
    bg_hex character varying(9) NOT NULL,
    text_hex character varying(9) NOT NULL,
    accent_hex character varying(9) NOT NULL,
    image_url character varying(500),
    blurhash character varying(120),
    tone character varying(40),
    shape character varying(40),
    sort integer NOT NULL,
    active boolean NOT NULL,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    updated_at timestamp with time zone NOT NULL
);


ALTER TABLE public.offers OWNER TO kali;

--
-- Name: offers_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.offers_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.offers_id_seq OWNER TO kali;

--
-- Name: offers_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.offers_id_seq OWNED BY public.offers.id;


--
-- Name: order_items; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.order_items (
    id integer NOT NULL,
    order_id integer NOT NULL,
    product_id integer NOT NULL,
    variant_id integer,
    sku character varying(64),
    product_name character varying(160) NOT NULL,
    shade character varying(80) NOT NULL,
    quantity integer NOT NULL,
    unit_price_cents integer NOT NULL,
    meta json
);


ALTER TABLE public.order_items OWNER TO kali;

--
-- Name: order_items_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.order_items_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.order_items_id_seq OWNER TO kali;

--
-- Name: order_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.order_items_id_seq OWNED BY public.order_items.id;


--
-- Name: orders; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.orders (
    id integer NOT NULL,
    number character varying(40) NOT NULL,
    user_id integer,
    email character varying(255) NOT NULL,
    status character varying(40) NOT NULL,
    shipping_address json NOT NULL,
    payment_method character varying(40) NOT NULL,
    payment_status character varying(40) NOT NULL,
    payment_intent_id character varying(120),
    shipping_provider_id character varying(120),
    tracking_code character varying(120),
    tracking_url character varying(500),
    label_url character varying(500),
    subtotal_cents integer NOT NULL,
    shipping_cents integer NOT NULL,
    tax_cents integer NOT NULL,
    total_cents integer NOT NULL,
    discount_cents integer NOT NULL,
    discount_code character varying(40),
    gift_card_cents integer NOT NULL,
    gift_card_id integer,
    points_redeemed integer NOT NULL,
    points_discount_cents integer NOT NULL,
    extras_cents integer DEFAULT 0 NOT NULL,
    member_discount_cents integer DEFAULT 0 NOT NULL,
    phone character varying(40),
    whatsapp_opt_in boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.orders OWNER TO kali;

--
-- Name: orders_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.orders_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.orders_id_seq OWNER TO kali;

--
-- Name: orders_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.orders_id_seq OWNED BY public.orders.id;


--
-- Name: password_resets; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.password_resets (
    id integer NOT NULL,
    user_id integer NOT NULL,
    token_hash character varying(64) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone
);


ALTER TABLE public.password_resets OWNER TO kali;

--
-- Name: password_resets_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.password_resets_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.password_resets_id_seq OWNER TO kali;

--
-- Name: password_resets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.password_resets_id_seq OWNED BY public.password_resets.id;


--
-- Name: points_transactions; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.points_transactions (
    id integer NOT NULL,
    user_id integer NOT NULL,
    delta integer NOT NULL,
    status character varying(20) NOT NULL,
    reason character varying(40) NOT NULL,
    note character varying(200),
    order_id integer,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.points_transactions OWNER TO kali;

--
-- Name: points_transactions_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.points_transactions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.points_transactions_id_seq OWNER TO kali;

--
-- Name: points_transactions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.points_transactions_id_seq OWNED BY public.points_transactions.id;


--
-- Name: pos_sale_items; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.pos_sale_items (
    id integer NOT NULL,
    sale_id integer NOT NULL,
    product_id integer NOT NULL,
    variant_id integer NOT NULL,
    product_name character varying(160) NOT NULL,
    variant_name character varying(80) NOT NULL,
    sku character varying(64) NOT NULL,
    barcode character varying(64),
    quantity integer NOT NULL,
    unit_price_cents integer NOT NULL,
    line_total_cents integer NOT NULL
);


ALTER TABLE public.pos_sale_items OWNER TO kali;

--
-- Name: pos_sale_items_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.pos_sale_items_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.pos_sale_items_id_seq OWNER TO kali;

--
-- Name: pos_sale_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.pos_sale_items_id_seq OWNED BY public.pos_sale_items.id;


--
-- Name: pos_sales; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.pos_sales (
    id integer NOT NULL,
    number character varying(40) NOT NULL,
    request_key character varying(80) NOT NULL,
    branch_id integer NOT NULL,
    cashier_id integer NOT NULL,
    payment_method character varying(20) NOT NULL,
    subtotal_cents integer NOT NULL,
    total_cents integer NOT NULL,
    tendered_cents integer NOT NULL,
    change_cents integer NOT NULL,
    created_at timestamp with time zone NOT NULL,
    request_fingerprint character varying(64),
    branch_name character varying(120) DEFAULT ''::character varying NOT NULL,
    branch_address character varying(300),
    payment_reference character varying(120),
    payment_confirmed_at timestamp with time zone
);


ALTER TABLE public.pos_sales OWNER TO kali;

--
-- Name: pos_sales_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.pos_sales_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.pos_sales_id_seq OWNER TO kali;

--
-- Name: pos_sales_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.pos_sales_id_seq OWNED BY public.pos_sales.id;


--
-- Name: pos_scanner_events; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.pos_scanner_events (
    id integer NOT NULL,
    session_id character varying(48) NOT NULL,
    event_key character varying(80) NOT NULL,
    scanner_id integer NOT NULL,
    item json NOT NULL,
    created_at integer NOT NULL
);


ALTER TABLE public.pos_scanner_events OWNER TO kali;

--
-- Name: pos_scanner_events_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.pos_scanner_events_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.pos_scanner_events_id_seq OWNER TO kali;

--
-- Name: pos_scanner_events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.pos_scanner_events_id_seq OWNED BY public.pos_scanner_events.id;


--
-- Name: pos_scanner_sessions; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.pos_scanner_sessions (
    id character varying(48) NOT NULL,
    code_hash character varying(64) NOT NULL,
    branch_id integer NOT NULL,
    owner_id integer NOT NULL,
    scanner_id integer,
    created_at integer NOT NULL,
    pair_expires_at integer NOT NULL,
    expires_at integer NOT NULL,
    last_web_seen integer NOT NULL,
    closed_at integer
);


ALTER TABLE public.pos_scanner_sessions OWNER TO kali;

--
-- Name: product_images; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.product_images (
    id integer NOT NULL,
    product_id integer NOT NULL,
    url character varying(500) NOT NULL,
    alt character varying(200),
    blurhash character varying(120),
    sort integer NOT NULL
);


ALTER TABLE public.product_images OWNER TO kali;

--
-- Name: product_images_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.product_images_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.product_images_id_seq OWNER TO kali;

--
-- Name: product_images_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.product_images_id_seq OWNED BY public.product_images.id;


--
-- Name: product_variants; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.product_variants (
    id integer NOT NULL,
    product_id integer NOT NULL,
    sku character varying(64) NOT NULL,
    name character varying(80) NOT NULL,
    shade_hex character varying(9),
    stock integer NOT NULL,
    price_cents integer,
    image_url character varying(500),
    sort integer NOT NULL,
    active boolean NOT NULL,
    barcode character varying(64)
);


ALTER TABLE public.product_variants OWNER TO kali;

--
-- Name: product_variants_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.product_variants_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.product_variants_id_seq OWNER TO kali;

--
-- Name: product_variants_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.product_variants_id_seq OWNED BY public.product_variants.id;


--
-- Name: products; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.products (
    id integer NOT NULL,
    slug character varying(160) NOT NULL,
    name character varying(160) NOT NULL,
    description text NOT NULL,
    product_type character varying(180) NOT NULL,
    price_cents integer NOT NULL,
    old_price_cents integer,
    badge character varying(80),
    tone character varying(40) NOT NULL,
    shape character varying(40) NOT NULL,
    category character varying(40) NOT NULL,
    brand_id integer,
    kind character varying(20) DEFAULT 'product'::character varying NOT NULL,
    wear_type character varying(30),
    specs json DEFAULT '[]'::json NOT NULL,
    routine_step character varying(20),
    pao_months integer,
    mini_of_id integer,
    contains json DEFAULT '[]'::json NOT NULL,
    credit_cents integer DEFAULT 0 NOT NULL,
    ingredients json NOT NULL,
    finish character varying(30),
    skin_types json NOT NULL,
    tags json NOT NULL,
    replenish_days integer,
    announced_at timestamp with time zone,
    is_new boolean NOT NULL,
    is_bestseller boolean NOT NULL,
    image_url character varying(500),
    blurhash character varying(120),
    subtitle character varying(240),
    what_it_does text,
    how_to_use text,
    rating double precision NOT NULL,
    review_count integer NOT NULL,
    sort integer NOT NULL,
    active boolean NOT NULL,
    shade_names json DEFAULT '[]'::json NOT NULL
);


ALTER TABLE public.products OWNER TO kali;

--
-- Name: products_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.products_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.products_id_seq OWNER TO kali;

--
-- Name: products_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.products_id_seq OWNED BY public.products.id;


--
-- Name: referrals; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.referrals (
    id integer NOT NULL,
    referrer_id integer NOT NULL,
    referee_id integer NOT NULL,
    status character varying(20) NOT NULL,
    welcome_code character varying(40),
    order_id integer,
    created_at timestamp with time zone NOT NULL,
    rewarded_at timestamp with time zone
);


ALTER TABLE public.referrals OWNER TO kali;

--
-- Name: referrals_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.referrals_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.referrals_id_seq OWNER TO kali;

--
-- Name: referrals_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.referrals_id_seq OWNED BY public.referrals.id;


--
-- Name: return_items; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.return_items (
    id integer NOT NULL,
    return_id integer NOT NULL,
    order_item_id integer NOT NULL,
    quantity integer NOT NULL,
    reason character varying(40) NOT NULL
);


ALTER TABLE public.return_items OWNER TO kali;

--
-- Name: return_items_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.return_items_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.return_items_id_seq OWNER TO kali;

--
-- Name: return_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.return_items_id_seq OWNED BY public.return_items.id;


--
-- Name: return_requests; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.return_requests (
    id integer NOT NULL,
    number character varying(40) NOT NULL,
    order_id integer NOT NULL,
    user_id integer,
    email character varying(255) NOT NULL,
    status character varying(20) NOT NULL,
    notes text,
    resolution_note text,
    refund_cents integer,
    refund_reference character varying(120),
    restocked boolean NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL
);


ALTER TABLE public.return_requests OWNER TO kali;

--
-- Name: return_requests_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.return_requests_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.return_requests_id_seq OWNER TO kali;

--
-- Name: return_requests_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.return_requests_id_seq OWNED BY public.return_requests.id;


--
-- Name: review_photos; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.review_photos (
    id integer NOT NULL,
    review_id integer NOT NULL,
    url character varying(500) NOT NULL,
    sort integer NOT NULL
);


ALTER TABLE public.review_photos OWNER TO kali;

--
-- Name: review_photos_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.review_photos_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.review_photos_id_seq OWNER TO kali;

--
-- Name: review_photos_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.review_photos_id_seq OWNED BY public.review_photos.id;


--
-- Name: review_votes; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.review_votes (
    id integer NOT NULL,
    review_id integer NOT NULL,
    voter_key character varying(80) NOT NULL
);


ALTER TABLE public.review_votes OWNER TO kali;

--
-- Name: review_votes_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.review_votes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.review_votes_id_seq OWNER TO kali;

--
-- Name: review_votes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.review_votes_id_seq OWNED BY public.review_votes.id;


--
-- Name: reviews; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.reviews (
    id integer NOT NULL,
    product_id integer NOT NULL,
    user_id integer NOT NULL,
    author_name character varying(80) NOT NULL,
    rating integer NOT NULL,
    title character varying(120) NOT NULL,
    body text NOT NULL,
    shade_hex character varying(9),
    skin_tone character varying(20),
    skin_type character varying(20),
    verified_purchase boolean NOT NULL,
    status character varying(20) NOT NULL,
    helpful_count integer NOT NULL,
    reply text,
    created_at timestamp with time zone NOT NULL,
    moderated_at timestamp with time zone
);


ALTER TABLE public.reviews OWNER TO kali;

--
-- Name: reviews_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.reviews_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.reviews_id_seq OWNER TO kali;

--
-- Name: reviews_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.reviews_id_seq OWNED BY public.reviews.id;


--
-- Name: ritual_reminders; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.ritual_reminders (
    id integer NOT NULL,
    user_id integer NOT NULL,
    product_id integer NOT NULL,
    variant_id integer,
    order_id integer,
    due_at timestamp with time zone NOT NULL,
    status character varying(20) NOT NULL,
    sent_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.ritual_reminders OWNER TO kali;

--
-- Name: ritual_reminders_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.ritual_reminders_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.ritual_reminders_id_seq OWNER TO kali;

--
-- Name: ritual_reminders_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.ritual_reminders_id_seq OWNED BY public.ritual_reminders.id;


--
-- Name: saved_addresses; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.saved_addresses (
    id integer NOT NULL,
    user_id integer NOT NULL,
    label character varying(40),
    first_name character varying(80) NOT NULL,
    last_name character varying(80) NOT NULL,
    address character varying(200) NOT NULL,
    apartment character varying(120),
    city character varying(100) NOT NULL,
    region character varying(100) NOT NULL,
    postal_code character varying(20) NOT NULL,
    country character varying(2) NOT NULL,
    phone character varying(40),
    is_default boolean NOT NULL,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.saved_addresses OWNER TO kali;

--
-- Name: saved_addresses_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.saved_addresses_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.saved_addresses_id_seq OWNER TO kali;

--
-- Name: saved_addresses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.saved_addresses_id_seq OWNED BY public.saved_addresses.id;


--
-- Name: skin_checks; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.skin_checks (
    id integer NOT NULL,
    user_id integer NOT NULL,
    source character varying(20) NOT NULL,
    skin_type character varying(20),
    concerns json NOT NULL,
    scores json NOT NULL,
    confidence double precision,
    note character varying(60),
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.skin_checks OWNER TO kali;

--
-- Name: skin_checks_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.skin_checks_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.skin_checks_id_seq OWNER TO kali;

--
-- Name: skin_checks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.skin_checks_id_seq OWNED BY public.skin_checks.id;


--
-- Name: staff_branches; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.staff_branches (
    user_id integer NOT NULL,
    branch_id integer NOT NULL
);


ALTER TABLE public.staff_branches OWNER TO kali;

--
-- Name: staff_invitations; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.staff_invitations (
    id integer NOT NULL,
    email character varying(255) NOT NULL,
    token_hash character varying(64) NOT NULL,
    role_id integer NOT NULL,
    branch_ids json NOT NULL,
    created_by integer NOT NULL,
    created_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    revoked_at timestamp with time zone
);


ALTER TABLE public.staff_invitations OWNER TO kali;

--
-- Name: staff_invitations_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.staff_invitations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.staff_invitations_id_seq OWNER TO kali;

--
-- Name: staff_invitations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.staff_invitations_id_seq OWNED BY public.staff_invitations.id;


--
-- Name: staff_members; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.staff_members (
    user_id integer NOT NULL,
    role_id integer NOT NULL,
    active boolean NOT NULL,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.staff_members OWNER TO kali;

--
-- Name: staff_roles; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.staff_roles (
    id integer NOT NULL,
    code character varying(40) NOT NULL,
    name character varying(120) NOT NULL,
    permissions json NOT NULL,
    is_builtin boolean NOT NULL,
    active boolean NOT NULL,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.staff_roles OWNER TO kali;

--
-- Name: staff_roles_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.staff_roles_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.staff_roles_id_seq OWNER TO kali;

--
-- Name: staff_roles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.staff_roles_id_seq OWNED BY public.staff_roles.id;


--
-- Name: stock_alerts; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.stock_alerts (
    id integer NOT NULL,
    variant_id integer NOT NULL,
    email character varying(255) NOT NULL,
    user_id integer,
    created_at timestamp with time zone NOT NULL,
    notified_at timestamp with time zone
);


ALTER TABLE public.stock_alerts OWNER TO kali;

--
-- Name: stock_alerts_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.stock_alerts_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.stock_alerts_id_seq OWNER TO kali;

--
-- Name: stock_alerts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.stock_alerts_id_seq OWNED BY public.stock_alerts.id;


--
-- Name: stores; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.stores (
    id integer NOT NULL,
    slug character varying(120) NOT NULL,
    city character varying(80) NOT NULL,
    name character varying(120) NOT NULL,
    address character varying(240) NOT NULL,
    hours character varying(160),
    phone character varying(40),
    lat double precision,
    lng double precision,
    directions_url character varying(500),
    bg_hex character varying(9) NOT NULL,
    text_hex character varying(9) NOT NULL,
    accent_hex character varying(9) NOT NULL,
    image_url character varying(500),
    blurhash character varying(120),
    tone character varying(40),
    shape character varying(40),
    sort integer NOT NULL,
    active boolean NOT NULL,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    updated_at timestamp with time zone NOT NULL
);


ALTER TABLE public.stores OWNER TO kali;

--
-- Name: stores_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.stores_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.stores_id_seq OWNER TO kali;

--
-- Name: stores_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.stores_id_seq OWNED BY public.stores.id;


--
-- Name: user_notifications; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.user_notifications (
    id integer NOT NULL,
    user_id integer,
    kind character varying(30) NOT NULL,
    title character varying(120) NOT NULL,
    body character varying(400) NOT NULL,
    route character varying(300),
    image_url character varying(500),
    source character varying(20) NOT NULL,
    created_at timestamp with time zone NOT NULL,
    read_at timestamp with time zone,
    pushed_at timestamp with time zone,
    recipients integer NOT NULL
);


ALTER TABLE public.user_notifications OWNER TO kali;

--
-- Name: user_notifications_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.user_notifications_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.user_notifications_id_seq OWNER TO kali;

--
-- Name: user_notifications_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.user_notifications_id_seq OWNED BY public.user_notifications.id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.users (
    id integer NOT NULL,
    name character varying(120) NOT NULL,
    email character varying(255) NOT NULL,
    password_hash character varying(255) NOT NULL,
    google_sub character varying(64),
    is_active boolean NOT NULL,
    is_admin boolean NOT NULL,
    created_at timestamp with time zone NOT NULL,
    beauty_profile json,
    referral_code character varying(20),
    referred_by_id integer,
    notification_prefs json
);


ALTER TABLE public.users OWNER TO kali;

--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.users_id_seq OWNER TO kali;

--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: webhook_events; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.webhook_events (
    id integer NOT NULL,
    provider character varying(30) NOT NULL,
    event_id character varying(120) NOT NULL,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.webhook_events OWNER TO kali;

--
-- Name: webhook_events_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.webhook_events_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.webhook_events_id_seq OWNER TO kali;

--
-- Name: webhook_events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.webhook_events_id_seq OWNED BY public.webhook_events.id;


--
-- Name: whatsapp_contacts; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.whatsapp_contacts (
    id integer NOT NULL,
    wa_id character varying(20) NOT NULL,
    name character varying(120),
    user_id integer,
    opted_out boolean NOT NULL,
    needs_human boolean NOT NULL,
    last_inbound_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.whatsapp_contacts OWNER TO kali;

--
-- Name: whatsapp_contacts_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.whatsapp_contacts_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.whatsapp_contacts_id_seq OWNER TO kali;

--
-- Name: whatsapp_contacts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.whatsapp_contacts_id_seq OWNED BY public.whatsapp_contacts.id;


--
-- Name: whatsapp_messages; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.whatsapp_messages (
    id integer NOT NULL,
    wa_id character varying(20) NOT NULL,
    direction character varying(3) NOT NULL,
    kind character varying(30) NOT NULL,
    body text,
    provider_id character varying(160),
    status character varying(20) NOT NULL,
    error character varying(300),
    order_number character varying(40),
    products json NOT NULL,
    created_at timestamp with time zone NOT NULL
);


ALTER TABLE public.whatsapp_messages OWNER TO kali;

--
-- Name: whatsapp_messages_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.whatsapp_messages_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.whatsapp_messages_id_seq OWNER TO kali;

--
-- Name: whatsapp_messages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.whatsapp_messages_id_seq OWNED BY public.whatsapp_messages.id;


--
-- Name: wishlist_items; Type: TABLE; Schema: public; Owner: kali
--

CREATE TABLE public.wishlist_items (
    id integer NOT NULL,
    user_id integer NOT NULL,
    product_id integer NOT NULL
);


ALTER TABLE public.wishlist_items OWNER TO kali;

--
-- Name: wishlist_items_id_seq; Type: SEQUENCE; Schema: public; Owner: kali
--

CREATE SEQUENCE public.wishlist_items_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE public.wishlist_items_id_seq OWNER TO kali;

--
-- Name: wishlist_items_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: kali
--

ALTER SEQUENCE public.wishlist_items_id_seq OWNED BY public.wishlist_items.id;


--
-- Name: admin_actions id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.admin_actions ALTER COLUMN id SET DEFAULT nextval('public.admin_actions_id_seq'::regclass);


--
-- Name: ai_tryons id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.ai_tryons ALTER COLUMN id SET DEFAULT nextval('public.ai_tryons_id_seq'::regclass);


--
-- Name: analytics_events id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.analytics_events ALTER COLUMN id SET DEFAULT nextval('public.analytics_events_id_seq'::regclass);


--
-- Name: announcements id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.announcements ALTER COLUMN id SET DEFAULT nextval('public.announcements_id_seq'::regclass);


--
-- Name: app_settings id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.app_settings ALTER COLUMN id SET DEFAULT nextval('public.app_settings_id_seq'::regclass);


--
-- Name: auth_batches id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.auth_batches ALTER COLUMN id SET DEFAULT nextval('public.auth_batches_id_seq'::regclass);


--
-- Name: auth_codes id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.auth_codes ALTER COLUMN id SET DEFAULT nextval('public.auth_codes_id_seq'::regclass);


--
-- Name: auth_scans id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.auth_scans ALTER COLUMN id SET DEFAULT nextval('public.auth_scans_id_seq'::regclass);


--
-- Name: banners id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.banners ALTER COLUMN id SET DEFAULT nextval('public.banners_id_seq'::regclass);


--
-- Name: branches id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.branches ALTER COLUMN id SET DEFAULT nextval('public.branches_id_seq'::regclass);


--
-- Name: brands id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.brands ALTER COLUMN id SET DEFAULT nextval('public.brands_id_seq'::regclass);


--
-- Name: cart_adjustments id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.cart_adjustments ALTER COLUMN id SET DEFAULT nextval('public.cart_adjustments_id_seq'::regclass);


--
-- Name: cart_items id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.cart_items ALTER COLUMN id SET DEFAULT nextval('public.cart_items_id_seq'::regclass);


--
-- Name: cart_meta id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.cart_meta ALTER COLUMN id SET DEFAULT nextval('public.cart_meta_id_seq'::regclass);


--
-- Name: categories id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.categories ALTER COLUMN id SET DEFAULT nextval('public.categories_id_seq'::regclass);


--
-- Name: contact_messages id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.contact_messages ALTER COLUMN id SET DEFAULT nextval('public.contact_messages_id_seq'::regclass);


--
-- Name: content_pages id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.content_pages ALTER COLUMN id SET DEFAULT nextval('public.content_pages_id_seq'::regclass);


--
-- Name: device_tokens id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.device_tokens ALTER COLUMN id SET DEFAULT nextval('public.device_tokens_id_seq'::regclass);


--
-- Name: discount_codes id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.discount_codes ALTER COLUMN id SET DEFAULT nextval('public.discount_codes_id_seq'::regclass);


--
-- Name: discount_redemptions id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.discount_redemptions ALTER COLUMN id SET DEFAULT nextval('public.discount_redemptions_id_seq'::regclass);


--
-- Name: faq_entries id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.faq_entries ALTER COLUMN id SET DEFAULT nextval('public.faq_entries_id_seq'::regclass);


--
-- Name: gift_card_transactions id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.gift_card_transactions ALTER COLUMN id SET DEFAULT nextval('public.gift_card_transactions_id_seq'::regclass);


--
-- Name: gift_cards id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.gift_cards ALTER COLUMN id SET DEFAULT nextval('public.gift_cards_id_seq'::regclass);


--
-- Name: inventory_levels id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.inventory_levels ALTER COLUMN id SET DEFAULT nextval('public.inventory_levels_id_seq'::regclass);


--
-- Name: inventory_movements id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.inventory_movements ALTER COLUMN id SET DEFAULT nextval('public.inventory_movements_id_seq'::regclass);


--
-- Name: journal_articles id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.journal_articles ALTER COLUMN id SET DEFAULT nextval('public.journal_articles_id_seq'::regclass);


--
-- Name: media_assets id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.media_assets ALTER COLUMN id SET DEFAULT nextval('public.media_assets_id_seq'::regclass);


--
-- Name: memberships id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.memberships ALTER COLUMN id SET DEFAULT nextval('public.memberships_id_seq'::regclass);


--
-- Name: newsletter_subscribers id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.newsletter_subscribers ALTER COLUMN id SET DEFAULT nextval('public.newsletter_subscribers_id_seq'::regclass);


--
-- Name: notification_reads id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.notification_reads ALTER COLUMN id SET DEFAULT nextval('public.notification_reads_id_seq'::regclass);


--
-- Name: offers id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.offers ALTER COLUMN id SET DEFAULT nextval('public.offers_id_seq'::regclass);


--
-- Name: order_items id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.order_items ALTER COLUMN id SET DEFAULT nextval('public.order_items_id_seq'::regclass);


--
-- Name: orders id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.orders ALTER COLUMN id SET DEFAULT nextval('public.orders_id_seq'::regclass);


--
-- Name: password_resets id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.password_resets ALTER COLUMN id SET DEFAULT nextval('public.password_resets_id_seq'::regclass);


--
-- Name: points_transactions id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.points_transactions ALTER COLUMN id SET DEFAULT nextval('public.points_transactions_id_seq'::regclass);


--
-- Name: pos_sale_items id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_sale_items ALTER COLUMN id SET DEFAULT nextval('public.pos_sale_items_id_seq'::regclass);


--
-- Name: pos_sales id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_sales ALTER COLUMN id SET DEFAULT nextval('public.pos_sales_id_seq'::regclass);


--
-- Name: pos_scanner_events id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_scanner_events ALTER COLUMN id SET DEFAULT nextval('public.pos_scanner_events_id_seq'::regclass);


--
-- Name: product_images id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.product_images ALTER COLUMN id SET DEFAULT nextval('public.product_images_id_seq'::regclass);


--
-- Name: product_variants id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.product_variants ALTER COLUMN id SET DEFAULT nextval('public.product_variants_id_seq'::regclass);


--
-- Name: products id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.products ALTER COLUMN id SET DEFAULT nextval('public.products_id_seq'::regclass);


--
-- Name: referrals id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.referrals ALTER COLUMN id SET DEFAULT nextval('public.referrals_id_seq'::regclass);


--
-- Name: return_items id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.return_items ALTER COLUMN id SET DEFAULT nextval('public.return_items_id_seq'::regclass);


--
-- Name: return_requests id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.return_requests ALTER COLUMN id SET DEFAULT nextval('public.return_requests_id_seq'::regclass);


--
-- Name: review_photos id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.review_photos ALTER COLUMN id SET DEFAULT nextval('public.review_photos_id_seq'::regclass);


--
-- Name: review_votes id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.review_votes ALTER COLUMN id SET DEFAULT nextval('public.review_votes_id_seq'::regclass);


--
-- Name: reviews id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.reviews ALTER COLUMN id SET DEFAULT nextval('public.reviews_id_seq'::regclass);


--
-- Name: ritual_reminders id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.ritual_reminders ALTER COLUMN id SET DEFAULT nextval('public.ritual_reminders_id_seq'::regclass);


--
-- Name: saved_addresses id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.saved_addresses ALTER COLUMN id SET DEFAULT nextval('public.saved_addresses_id_seq'::regclass);


--
-- Name: skin_checks id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.skin_checks ALTER COLUMN id SET DEFAULT nextval('public.skin_checks_id_seq'::regclass);


--
-- Name: staff_invitations id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.staff_invitations ALTER COLUMN id SET DEFAULT nextval('public.staff_invitations_id_seq'::regclass);


--
-- Name: staff_roles id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.staff_roles ALTER COLUMN id SET DEFAULT nextval('public.staff_roles_id_seq'::regclass);


--
-- Name: stock_alerts id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.stock_alerts ALTER COLUMN id SET DEFAULT nextval('public.stock_alerts_id_seq'::regclass);


--
-- Name: stores id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.stores ALTER COLUMN id SET DEFAULT nextval('public.stores_id_seq'::regclass);


--
-- Name: user_notifications id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.user_notifications ALTER COLUMN id SET DEFAULT nextval('public.user_notifications_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: webhook_events id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.webhook_events ALTER COLUMN id SET DEFAULT nextval('public.webhook_events_id_seq'::regclass);


--
-- Name: whatsapp_contacts id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.whatsapp_contacts ALTER COLUMN id SET DEFAULT nextval('public.whatsapp_contacts_id_seq'::regclass);


--
-- Name: whatsapp_messages id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.whatsapp_messages ALTER COLUMN id SET DEFAULT nextval('public.whatsapp_messages_id_seq'::regclass);


--
-- Name: wishlist_items id; Type: DEFAULT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.wishlist_items ALTER COLUMN id SET DEFAULT nextval('public.wishlist_items_id_seq'::regclass);


--
-- Data for Name: admin_actions; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.admin_actions (id, user_id, method, path, status_code, source, created_at) FROM stdin;
1	4	PATCH	/api/v1/admin/branches/1	200	dashboard	2026-10-09 07:11:22.326852+00
2	4	POST	/api/v1/admin/branches	201	dashboard	2026-10-09 07:11:32.698227+00
3	4	POST	/api/v1/admin/inventory/adjust	200	dashboard	2026-10-09 07:12:07.738154+00
4	4	POST	/api/v1/admin/gift-cards	201	dashboard	2026-10-09 07:49:44.389558+00
5	4	POST	/api/v1/admin/media	201	dashboard	2026-10-09 07:50:33.668087+00
6	4	POST	/api/v1/admin/notifications/broadcast	200	dashboard	2026-10-09 07:50:43.547139+00
7	4	POST	/api/v1/admin/staff/members	404	dashboard	2026-10-09 09:02:31.16532+00
8	4	POST	/api/v1/admin/staff/members	201	dashboard	2026-10-09 09:03:04.746233+00
9	4	PATCH	/api/v1/admin/staff/members/5	200	dashboard	2026-10-09 09:21:11.257871+00
10	4	POST	/api/v1/admin/staff/members	409	dashboard	2026-10-09 09:22:06.807897+00
11	4	POST	/api/v1/admin/staff/invitations	409	dashboard	2026-10-09 09:22:45.008162+00
12	4	POST	/api/v1/admin/staff/invitations	201	dashboard	2026-10-09 09:23:58.623488+00
13	4	POST	/api/v1/admin/staff/members	404	dashboard	2026-10-09 09:24:23.524583+00
14	4	POST	/api/v1/admin/staff/invitations/1/revoke	200	dashboard	2026-10-09 09:26:15.368438+00
15	4	POST	/api/v1/admin/staff/invitations	201	dashboard	2026-10-09 09:26:24.223632+00
16	4	POST	/api/v1/admin/staff/invitations	201	dashboard	2026-10-09 09:27:46.51833+00
17	4	POST	/api/v1/admin/staff/invitations/3/revoke	200	dashboard	2026-10-09 09:27:51.744139+00
18	4	POST	/api/v1/admin/staff/members	201	dashboard	2026-10-09 09:29:07.087606+00
19	4	DELETE	/api/v1/admin/staff/members/5	200	dashboard	2026-10-09 09:32:05.376229+00
20	4	DELETE	/api/v1/admin/staff/members/3	200	dashboard	2026-10-09 09:32:07.70322+00
21	4	POST	/api/v1/admin/staff/invitations	201	dashboard	2026-10-09 09:35:54.617111+00
22	4	POST	/api/v1/admin/staff/invitations/4/revoke	200	dashboard	2026-10-09 09:48:41.231732+00
23	4	POST	/api/v1/admin/staff/members	201	dashboard	2026-10-09 09:48:57.057669+00
24	4	POST	/api/v1/admin/staff/invitations	201	dashboard	2026-10-09 09:50:03.92164+00
25	5	POST	/api/v1/staff/invitations/accept	200	staff-invite	2026-10-09 09:50:28.24275+00
26	1	POST	/api/v1/admin/pos/quote	200	\N	2026-10-09 10:48:41.238003+00
27	1	POST	/api/v1/admin/pos/sales	422	\N	2026-10-09 10:48:41.248279+00
28	1	POST	/api/v1/admin/pos/sales	409	\N	2026-10-09 10:48:41.262231+00
29	4	PATCH	/api/v1/admin/staff/members/5	200	dashboard	2026-10-09 11:03:17.837433+00
30	1	POST	/api/v1/admin/staff/roles	201	\N	2026-10-09 11:05:34.227652+00
31	1	PATCH	/api/v1/admin/staff/members/5	200	\N	2026-10-09 11:05:34.239376+00
32	1	POST	/api/v1/admin/pos/quote	200	\N	2026-10-09 11:08:21.303082+00
33	5	POST	/api/v1/admin/pos/quote	200	\N	2026-10-09 11:24:25.05439+00
34	5	POST	/api/v1/admin/pos/sales	201	\N	2026-10-09 11:24:27.734668+00
35	1	POST	/api/v1/admin/pos/scanner/sessions	201	\N	2026-10-09 11:39:31.934628+00
36	1	POST	/api/v1/admin/pos/scanner/join	200	\N	2026-10-09 11:39:31.944169+00
37	1	POST	/api/v1/admin/pos/scanner/sessions/-Cqt_tqdW3WrajtSTh1w6m_GqlctQUcC/scan	201	\N	2026-10-09 11:39:31.959832+00
38	1	POST	/api/v1/admin/pos/scanner/sessions/-Cqt_tqdW3WrajtSTh1w6m_GqlctQUcC/scan	201	\N	2026-10-09 11:39:31.966809+00
39	1	POST	/api/v1/admin/pos/scanner/sessions/-Cqt_tqdW3WrajtSTh1w6m_GqlctQUcC/close	200	\N	2026-10-09 11:39:31.992665+00
40	5	POST	/api/v1/admin/pos/scanner/sessions	201	dashboard	2026-10-09 12:05:42.065032+00
41	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/heartbeat	200	dashboard	2026-10-09 12:05:42.445887+00
42	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/heartbeat	200	dashboard	2026-10-09 12:05:52.445363+00
43	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/heartbeat	200	dashboard	2026-10-09 12:06:02.451425+00
44	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/heartbeat	200	dashboard	2026-10-09 12:06:12.452471+00
45	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/heartbeat	200	dashboard	2026-10-09 12:06:22.457506+00
46	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/heartbeat	200	dashboard	2026-10-09 12:06:32.448887+00
47	5	POST	/api/v1/admin/pos/scanner/join	200	\N	2026-10-09 12:06:34.262391+00
48	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/heartbeat	200	dashboard	2026-10-09 12:06:42.45432+00
49	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/scan	201	\N	2026-10-09 12:06:47.9639+00
50	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/scan	201	\N	2026-10-09 12:06:50.815848+00
51	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/heartbeat	200	dashboard	2026-10-09 12:06:53.222725+00
52	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/heartbeat	200	dashboard	2026-10-09 12:07:04.218217+00
53	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/scan	201	\N	2026-10-09 12:07:09.243091+00
54	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/heartbeat	200	dashboard	2026-10-09 12:07:14.227321+00
55	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/heartbeat	200	dashboard	2026-10-09 12:07:27.232059+00
56	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/close	200	dashboard	2026-10-09 12:07:36.194646+00
57	5	POST	/api/v1/admin/pos/scanner/sessions/Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce/heartbeat	410	dashboard	2026-10-09 12:07:36.444228+00
58	5	POST	/api/v1/admin/pos/quote	200	dashboard	2026-10-09 12:07:44.131113+00
59	5	POST	/api/v1/admin/pos/sales	201	dashboard	2026-10-09 12:07:47.759947+00
\.


--
-- Data for Name: ai_tryons; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.ai_tryons (id, token, user_id, visitor, product_id, variant_id, status, result_url, error, provider_id, credits, created_at, finished_at) FROM stdin;
\.


--
-- Data for Name: alembic_version; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.alembic_version (version_num) FROM stdin;
0023
\.


--
-- Data for Name: analytics_events; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.analytics_events (id, name, anonymous_id, session_id, user_id, platform, path, product_id, order_number, value_cents, props, created_at) FROM stdin;
1	page_view	9209bab6-c3dd-4550-a9f1-202b59a074a0	56905418-80d4-445d-90d2-ad570b2b08d5	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 09:51:05.279939+00
2	page_view	9df32f46-a479-4822-a885-e46f2b611a91	2815c8ca-32ae-4075-9bbb-37287bad813b	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 09:58:49.692701+00
3	page_view	99f1e60e-d0c5-4b8a-a507-6c3c55a897a7	99287a81-cf86-4bbe-b9c9-b8687578132f	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 10:21:03.070331+00
4	page_view	99f1e60e-d0c5-4b8a-a507-6c3c55a897a7	4cc403fb-f6a6-413c-a064-358c2aad5ee1	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 10:23:06.961261+00
5	page_view	99f1e60e-d0c5-4b8a-a507-6c3c55a897a7	4cc403fb-f6a6-413c-a064-358c2aad5ee1	\N	web	/shade-passport	\N	\N	\N	{"title": "Shade Passport \\u2014 Kali Cosmetics"}	2026-10-08 10:23:22.418453+00
6	page_view	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 10:32:13.546071+00
7	page_view	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	\N	web	/account/login	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 10:32:20.156743+00
8	page_view	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 10:32:27.855856+00
9	add_to_cart	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	\N	web	/	14	\N	9600	{"product_id": 14, "sku": "GLASS-SKIN-SERUM-STD", "shade": "Default", "quantity": 2, "value": 96}	2026-10-08 10:32:35.204775+00
10	begin_checkout	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	\N	web	/checkout	\N	\N	10368	{"value": 103.68, "items": 2}	2026-10-08 10:32:35.204779+00
11	page_view	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	\N	web	/checkout	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 10:32:35.20478+00
12	page_view	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 10:32:35.20478+00
13	search_suggest_click	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	\N	web	/	\N	\N	\N	{"kind": "popular", "value": "red lip", "query": ""}	2026-10-08 10:32:45.639908+00
14	page_view	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	\N	web	/search?q=red%20lip	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 10:32:45.639913+00
15	search	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	\N	web	/search?q=red%20lip	\N	\N	\N	{"query": "red lip", "results": 1}	2026-10-08 10:32:45.639914+00
16	page_view	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	\N	web	/verify	\N	\N	\N	{"title": "Check a product is genuine \\u2014 Kali Cosmetics"}	2026-10-08 10:32:59.882752+00
17	page_view	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 11:06:17.034039+00
18	page_view	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 11:06:22.368551+00
19	page_view	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	\N	web	/account/login	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 11:06:22.368557+00
20	page_view	ea6906a6-c964-405a-ba09-f1daa854aea5	c6db33f7-50de-4107-9f6c-57155b3fb6ab	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 11:07:32.07159+00
21	page_view	2f50006d-7226-4cdb-a716-1bd3a0b3d0ce	55763143-5fef-412b-8223-87fa83188f22	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 11:07:32.144219+00
22	page_view	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	\N	web	/account/login	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 11:12:47.150501+00
23	page_view	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	2	web	/account	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 11:12:53.276695+00
24	sign_up	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	2	web	/account	\N	\N	\N	{"method": "google"}	2026-10-08 11:12:53.2767+00
25	page_view	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	2	web	/account/inbox	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 11:12:53.276701+00
26	page_view	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	2	web	/account/orders	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 11:12:58.998754+00
27	page_view	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	2	web	/shop	\N	\N	\N	{"title": "Shop all \\u2014 Kali Cosmetics"}	2026-10-08 11:12:58.998759+00
28	filter_apply	f6cc0775-8693-4c43-97ae-30434186de43	aaf10702-1434-42c2-abac-e2da9aa6637b	2	web	/shop	\N	\N	\N	{"facet": "finish", "value": "matte"}	2026-10-08 11:13:08.019929+00
29	page_view	ca35122b-67f5-48df-8643-29f61f02f9ff	d1898b47-591f-4d45-8a30-8e8cac8c4c2f	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 12:57:09.058856+00
30	page_view	ed0c7506-cc51-4dd0-9f23-162aec215392	0e94704f-e48d-495e-bd70-7e2f0bffc86e	\N	web	/create	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 13:09:25.096037+00
31	page_view	9df32f46-a479-4822-a885-e46f2b611a91	9679a676-95e1-4960-886c-8b7ec539b56d	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 13:38:23.010764+00
32	page_view	muzly6ay-cwe82vim04-b94llg	muzly66u-zmddtnnva7-nnxq5h	\N	android	/	\N	\N	\N	{}	2026-10-08 14:04:34.517383+00
33	push_permission	muzly6ay-cwe82vim04-b94llg	muzly66u-zmddtnnva7-nnxq5h	\N	android	\N	\N	\N	\N	{"status": "granted", "source": "launch"}	2026-10-08 14:04:43.111827+00
34	push_register_failed	muzly6ay-cwe82vim04-b94llg	muzly66u-zmddtnnva7-nnxq5h	\N	android	\N	\N	\N	\N	{"message": "Fetching the token failed: java.util.concurrent.ExecutionException: java.io.IOException: SERVICE_NOT_AVAILABLE"}	2026-10-08 14:04:43.111833+00
35	push_register_failed	muzly6ay-cwe82vim04-b94llg	muzly66u-zmddtnnva7-nnxq5h	\N	android	\N	\N	\N	\N	{"message": "Fetching the token failed: java.util.concurrent.ExecutionException: java.io.IOException: SERVICE_NOT_AVAILABLE"}	2026-10-08 14:04:43.111833+00
36	page_view	muzly6ay-cwe82vim04-b94llg	muzly66u-zmddtnnva7-nnxq5h	\N	android	/account	\N	\N	\N	{}	2026-10-08 14:04:43.111834+00
37	page_view	muzly6ay-cwe82vim04-b94llg	muzly66u-zmddtnnva7-nnxq5h	\N	android	/login	\N	\N	\N	{}	2026-10-08 14:04:43.111834+00
38	page_view	muzly6ay-cwe82vim04-b94llg	muzly66u-zmddtnnva7-nnxq5h	3	android	/google-return	\N	\N	\N	{}	2026-10-08 14:05:32.191417+00
39	push_register_failed	muzly6ay-cwe82vim04-b94llg	muzly66u-zmddtnnva7-nnxq5h	3	android	\N	\N	\N	\N	{"message": "Fetching the token failed: java.util.concurrent.ExecutionException: java.io.IOException: SERVICE_NOT_AVAILABLE"}	2026-10-08 14:05:32.191422+00
40	push_register_failed	muzly6ay-cwe82vim04-b94llg	muzly66u-zmddtnnva7-nnxq5h	3	android	\N	\N	\N	\N	{"message": "Fetching the token failed: java.util.concurrent.ExecutionException: java.io.IOException: SERVICE_NOT_AVAILABLE"}	2026-10-08 14:05:32.191422+00
41	page_view	muzly6ay-cwe82vim04-b94llg	muzly66u-zmddtnnva7-nnxq5h	3	android	/account	\N	\N	\N	{}	2026-10-08 14:05:32.191423+00
42	page_view	muzly6ay-cwe82vim04-b94llg	muzly66u-zmddtnnva7-nnxq5h	3	android	/account/inbox	\N	\N	\N	{}	2026-10-08 14:05:40.481102+00
43	loyalty_view	muzly6ay-cwe82vim04-b94llg	muzly66u-zmddtnnva7-nnxq5h	3	android	/account/loyalty	\N	\N	\N	{"points": 25, "tier": "muse"}	2026-10-08 14:05:40.481107+00
44	page_view	muzly6ay-cwe82vim04-b94llg	muzly66u-zmddtnnva7-nnxq5h	3	android	/account/loyalty	\N	\N	\N	{}	2026-10-08 14:05:40.481107+00
49	page_view	575989ef-a71c-49e1-897e-bcdb624aecff	1f334c96-1352-4fe7-85fc-524ed570a87b	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 15:38:54.023642+00
45	page_view	muzly6ay-cwe82vim04-b94llg	muzly66u-zmddtnnva7-nnxq5h	3	android	/	\N	\N	\N	{}	2026-10-08 14:05:56.751824+00
47	page_view	94e1fd47-4021-47bc-97c0-78990ebd650e	e737889c-ce0a-4f66-9bcb-e6cdc72ae3d0	\N	web	/video	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 14:22:55.040115+00
51	page_view	b9b95371-a407-458e-8848-20db13faa019	20ac9e05-d303-43ee-b801-3cbd7425b970	\N	web	/supercomputer	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 16:53:59.205176+00
46	select_shade	muzly6ay-cwe82vim04-b94llg	muzly66u-zmddtnnva7-nnxq5h	3	android	\N	12	\N	\N	{"product_id": 12, "sku": "AFTER-DARK-LIP-COLOUR-03", "shade": "#6d102f", "available": true}	2026-10-08 14:05:59.111261+00
48	page_view	97b6910b-96f2-438f-81b0-94dcd0939d8c	16182277-409c-4cc5-8de0-a10ce7de6e9c	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 15:38:15.164392+00
50	page_view	0aeab22f-12fa-4a49-be51-8e122832c926	4d240c02-9851-455c-8d00-ab6bf4399112	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 15:38:54.536807+00
52	page_view	929eb96e-98e5-4a86-9bd8-03868c611bb7	b6fe1662-a951-4106-b704-2daf75a31be8	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 17:43:43.651135+00
53	page_view	929eb96e-98e5-4a86-9bd8-03868c611bb7	b6fe1662-a951-4106-b704-2daf75a31be8	\N	web	/journal/night-routine	\N	\N	\N	{"title": "The seven-minute night routine we actually keep \\u2014 Kali Cosmetics"}	2026-10-08 17:44:27.896942+00
54	page_view	d6e07f43-0f3c-402d-a15f-c5e71c0eaf60	57a7374e-aa33-4ff9-95ab-db01d6f11a0c	\N	web	/photodump	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 18:10:45.534853+00
55	page_view	aa479be2-0f6c-495a-a47d-2ff1ac283418	e9e11915-ed4c-4274-a938-52ecfecd8a24	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 18:42:21.065608+00
56	page_view	aa8efc9b-1998-43bb-9288-90869b00fdb1	ca73742d-fc61-4d0f-808d-d839b2a86526	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 19:06:36.642934+00
57	page_view	70c76cef-c58b-484d-8700-35d2f7b50ea6	f526fb63-6911-42d8-b284-06da502b9d8f	\N	web	/create	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 19:22:48.390866+00
58	page_view	7b0e727b-4314-46fb-a012-cf8db01c8139	23857026-f397-4fdd-a15e-581970344ec0	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 20:06:23.541033+00
59	page_view	a315fb99-ed92-45bb-920b-eb66a9843f4a	69d50d05-d079-49d4-9bc2-ffa0d40401ec	\N	web	/journal	\N	\N	\N	{"title": "Journal \\u2014 Kali Cosmetics"}	2026-10-08 20:30:03.062174+00
60	page_view	bef9c606-278a-479c-987d-b4ad4e6d1ae4	d3499feb-2117-4494-a2e1-5920b8ed7145	\N	web	/privacy	\N	\N	\N	{"title": "Privacy policy \\u2014 Kali Cosmetics"}	2026-10-08 20:33:23.264205+00
61	page_view	8d8dc0be-2060-4fa2-9fe8-4369162bf54b	7db07090-9a2a-4c77-a353-092792354d3d	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 20:37:59.814062+00
62	page_view	3a27a56b-3876-4031-84c9-9704f4b5fec3	074df210-18b8-43c1-91aa-b16f5bb0b558	\N	web	/collections/bestsellers	\N	\N	\N	{"title": "Bestsellers \\u2014 Kali Cosmetics"}	2026-10-08 20:51:01.304851+00
63	page_view	a174d964-ef13-47d8-8003-08c185a0a903	ff0054f7-4cd9-4033-86f6-069975f41025	\N	web	/collections/eyes	\N	\N	\N	{"title": "Eye makeup \\u2014 Kali Cosmetics"}	2026-10-08 20:52:28.577177+00
64	page_view	98a6cd33-6341-4235-8797-6e2f0ed06310	73d8a9ab-0fba-447c-959f-08b7df1c8f9b	\N	web	/faq	\N	\N	\N	{"title": "Frequently asked. \\u2014 Kali Cosmetics"}	2026-10-08 20:59:28.151017+00
65	page_view	894c273d-c4fb-4a2e-ac21-7802ca953304	f5a70775-d11b-4934-91fc-7a389a39808c	\N	web	/privacy	\N	\N	\N	{"title": "Privacy policy \\u2014 Kali Cosmetics"}	2026-10-08 21:00:32.751919+00
66	page_view	eece8262-0210-4fc9-8b5f-091a4a883bd0	fba5596d-4451-44aa-ad68-468e01ce7a5c	\N	web	/shade-passport	\N	\N	\N	{"title": "Shade Passport \\u2014 Kali Cosmetics"}	2026-10-08 21:04:03.274607+00
67	page_view	ca44bf4d-6486-4c3b-a40d-3dd51984c75e	1ec5d1a1-d235-4d35-8450-a704a803be64	\N	web	/contact	\N	\N	\N	{"title": "We're here. \\u2014 Kali Cosmetics"}	2026-10-08 21:07:20.648264+00
68	page_view	696b6f8c-138f-409e-be40-462e4070e4bf	2be3ec45-417b-4eb1-ae04-af2fd97f045d	\N	web	/shipping	\N	\N	\N	{"title": "Shipping \\u2014 Kali Cosmetics"}	2026-10-08 21:24:01.533404+00
69	page_view	504ec6f5-5d37-4fdb-8db7-7b887e600552	7fbcf758-ec5c-4d0f-a143-6ac055f71e76	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 21:34:46.32905+00
70	page_view	4df3a885-a4c2-4c9f-bd9a-e1204aa47b1a	92855c51-3df1-4036-9097-ab676198d2b0	\N	web	/our-story	\N	\N	\N	{"title": "Not another beauty standard. \\u2014 Kali Cosmetics"}	2026-10-08 21:49:02.185143+00
71	page_view	278061d2-ae4a-45f6-947c-c41696ba1087	6a47392c-8a15-40ca-aabb-8bbbc5731db8	\N	web	/cinema	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 21:51:01.473572+00
72	page_view	278061d2-ae4a-45f6-947c-c41696ba1087	128cd1f7-97ac-4806-aa37-07c4eee678ad	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 21:51:44.16898+00
73	page_view	85d3968a-1e53-407c-86b3-424439a40d43	55722770-40eb-4ba0-9e90-f2acd04ec166	\N	web	/shorts	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 21:52:44.20734+00
74	page_view	278061d2-ae4a-45f6-947c-c41696ba1087	cb878038-ce6f-4a44-8c73-f74ad5967f93	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-08 21:53:50.82495+00
75	page_view	286c55de-eb62-4641-9f44-9b0bba9df4cd	08949e09-da4d-45e7-9ef6-ac340d0755c8	\N	web	/shop	\N	\N	\N	{"title": "Shop all \\u2014 Kali Cosmetics"}	2026-10-08 22:59:55.603694+00
76	page_view	13d34f3a-2ac0-4cba-9ead-7e1937411352	05ebc99c-b6e5-4ea8-b615-c6300d0282dc	\N	web	/returns	\N	\N	\N	{"title": "Returns \\u2014 Kali Cosmetics"}	2026-10-08 23:20:43.9174+00
77	page_view	007f7135-c391-4a9d-8b3a-38e0300d0c47	116c85ad-55f4-49d4-bfb7-6ca4169abd28	\N	web	/try-on	\N	\N	\N	{"title": "Virtual try-on \\u2014 Kali Cosmetics"}	2026-10-09 00:03:03.429219+00
78	try_on_open	007f7135-c391-4a9d-8b3a-38e0300d0c47	116c85ad-55f4-49d4-bfb7-6ca4169abd28	\N	web	/try-on	\N	\N	\N	{"studio": true, "embed": false, "product": null}	2026-10-09 00:03:03.429224+00
79	page_view	3cb12307-d788-403d-ae62-d808a1c61cab	6326e3a5-ec9e-46ae-8101-83aa4fd8e24b	\N	web	/accessibility	\N	\N	\N	{"title": "Accessibility \\u2014 Kali Cosmetics"}	2026-10-09 00:45:24.92244+00
80	page_view	ac3206b8-a618-4f87-bb42-d087d1d182d8	28e045fc-9477-497a-9103-77e158f276dd	\N	web	/cinema	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 01:26:41.009438+00
81	page_view	888307e6-0188-4905-91b1-2f69d445eb03	e0058beb-8562-4f4f-8f76-ae4bddc14cd9	\N	web	/ingredients	\N	\N	\N	{"title": "What goes in matters. \\u2014 Kali Cosmetics"}	2026-10-09 02:34:07.963996+00
82	page_view	e955e6a3-552b-4416-a4b3-d5ce39d1ff3a	f5da733a-c8bd-4cf3-a1e3-1230a291c272	\N	web	/stores	\N	\N	\N	{"title": "Find Kali in real life. \\u2014 Kali Cosmetics"}	2026-10-09 03:20:58.466473+00
83	page_view	muzly6ay-cwe82vim04-b94llg	mv0fkykh-z9v9n77iaa-fbspv7	3	android	/	\N	\N	\N	{}	2026-10-09 03:54:09.23312+00
84	page_view	muzly6ay-cwe82vim04-b94llg	mv0fkykh-z9v9n77iaa-fbspv7	3	android	/shop/collection/new	\N	\N	\N	{}	2026-10-09 03:54:34.670433+00
85	page_view	muzly6ay-cwe82vim04-b94llg	mv0fkykh-z9v9n77iaa-fbspv7	3	android	/shade-finder	\N	\N	\N	{}	2026-10-09 03:54:41.68789+00
86	page_view	muzly6ay-cwe82vim04-b94llg	mv0fkykh-z9v9n77iaa-fbspv7	3	android	/web-embed	\N	\N	\N	{}	2026-10-09 03:54:41.687895+00
87	page_view	11a82d09-d642-448e-a310-fd24d38be432	10dfe5cc-ad2b-4e2f-bd14-9c2ec6b2878c	\N	web	/try-on?embed=app	\N	\N	\N	{"title": "Virtual try-on \\u2014 Kali Cosmetics"}	2026-10-09 03:54:47.430122+00
88	try_on_open	11a82d09-d642-448e-a310-fd24d38be432	10dfe5cc-ad2b-4e2f-bd14-9c2ec6b2878c	\N	web	/try-on?embed=app	\N	\N	\N	{"studio": true, "embed": true, "product": null}	2026-10-09 03:54:47.430127+00
98	page_view	83a749cc-d2d2-4b24-b1c0-92539f54d6e2	4a94bb91-6c13-4c7a-9bc5-e844923c1125	\N	web	/login?expired=1	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:25:56.36196+00
89	page_view	muzly6ay-cwe82vim04-b94llg	mv0fkykh-z9v9n77iaa-fbspv7	3	android	/shade-finder	\N	\N	\N	{}	2026-10-09 03:55:28.13799+00
90	page_view	muzly6ay-cwe82vim04-b94llg	mv0fkykh-z9v9n77iaa-fbspv7	3	android	/	\N	\N	\N	{}	2026-10-09 03:55:28.137995+00
96	page_view	25af7c04-d444-464c-a28f-3e54041a528d	42459b36-aacf-4517-8138-0e67ab60deff	\N	web	/sustainability	\N	\N	\N	{"title": "Less waste. More accountability. \\u2014 Kali Cosmetics"}	2026-10-09 05:07:30.883794+00
97	page_view	49b2aee6-f79e-45f5-89ed-96088899996e	01f749e3-4d0b-4e65-9fcf-4b8884669f2e	\N	web	/contact	\N	\N	\N	{"title": "We're here. \\u2014 Kali Cosmetics"}	2026-10-09 05:11:35.067743+00
91	page_view	1d5745dc-9371-4c59-a7d2-772254220616	f2cbb052-1ff0-40d4-9f96-9c5bfa4fda48	\N	web	/returns	\N	\N	\N	{"title": "Returns \\u2014 Kali Cosmetics"}	2026-10-09 04:09:19.373526+00
95	page_view	bd11afb0-3488-439e-886d-ccfbb32667c4	fcea8032-880f-4855-bbad-7fd553f08b30	\N	web	/ingredients	\N	\N	\N	{"title": "What goes in matters. \\u2014 Kali Cosmetics"}	2026-10-09 05:05:51.923376+00
92	page_view	b29aa02b-1667-42ee-99b3-870d2c6d0422	248b90c2-c854-492d-a01c-4738cbc8e57b	\N	web	/journal	\N	\N	\N	{"title": "Journal \\u2014 Kali Cosmetics"}	2026-10-09 04:52:00.425428+00
99	page_view	83a749cc-d2d2-4b24-b1c0-92539f54d6e2	4a94bb91-6c13-4c7a-9bc5-e844923c1125	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:26:01.954369+00
100	page_view	eedd11bc-01a9-452d-beb1-e5699ae0975f	3cb66b1c-9ab4-4cae-b143-e329295edd37	\N	web	/shipping	\N	\N	\N	{"title": "Shipping \\u2014 Kali Cosmetics"}	2026-10-09 05:32:24.466493+00
93	page_view	033a6d2e-b215-434f-88e5-eeafc23c4ccf	2c9a0dea-228d-49f4-bec1-d2ea2afcf222	\N	web	/shade-passport	\N	\N	\N	{"title": "Shade Passport \\u2014 Kali Cosmetics"}	2026-10-09 04:56:08.199581+00
94	page_view	4eb6729d-272e-4fb5-91f3-3fe90be0080f	c17aea6d-dfbc-4f0c-9082-40d2a025645a	\N	web	/gift-cards	\N	\N	\N	{"title": "Gift cards \\u2014 Kali Cosmetics"}	2026-10-09 04:59:17.539659+00
101	page_view	a90662ea-32bc-4423-8186-48dd6b4a036c	6e2fce62-3dfe-4ff0-94c0-55a86d1f82da	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:35:55.683336+00
102	page_view	c82a0565-dca0-46bb-93ed-2cfa0a293d8a	96354fb9-b73c-4661-b003-e90ad0d0f8df	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:37:29.345955+00
103	page_view	c82a0565-dca0-46bb-93ed-2cfa0a293d8a	96354fb9-b73c-4661-b003-e90ad0d0f8df	\N	web	/shop	\N	\N	\N	{"title": "Shop all \\u2014 Kali Cosmetics"}	2026-10-09 05:37:43.810081+00
104	filter_apply	c82a0565-dca0-46bb-93ed-2cfa0a293d8a	96354fb9-b73c-4661-b003-e90ad0d0f8df	\N	web	/shop	\N	\N	\N	{"facet": "finish", "value": "natural"}	2026-10-09 05:37:47.957267+00
105	page_view	869e2f1f-6956-4bfd-b1fd-a76146fc12e5	1afc0bf4-7e20-48dd-9f6a-a2742e6e99dc	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:38:05.948641+00
106	filter_apply	c82a0565-dca0-46bb-93ed-2cfa0a293d8a	96354fb9-b73c-4661-b003-e90ad0d0f8df	\N	web	/shop?finish=natural	\N	\N	\N	{"facet": "tag", "value": "vegan"}	2026-10-09 05:38:06.332977+00
107	filter_apply	c82a0565-dca0-46bb-93ed-2cfa0a293d8a	96354fb9-b73c-4661-b003-e90ad0d0f8df	\N	web	/shop?finish=natural&tag=vegan	\N	\N	\N	{"facet": "price", "value": "10-100"}	2026-10-09 05:38:18.17027+00
108	page_view	c82a0565-dca0-46bb-93ed-2cfa0a293d8a	96354fb9-b73c-4661-b003-e90ad0d0f8df	\N	web	/shop?finish=natural&tag=vegan&min_price=10&max_price=100	\N	\N	\N	{"title": "Shop all \\u2014 Kali Cosmetics"}	2026-10-09 05:38:22.439902+00
109	page_view	21e42d89-705a-409f-ab24-1c41ec0a6a63	d5c64b41-e47c-49e6-9a74-20b05f22c832	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:38:23.505421+00
110	filter_apply	c82a0565-dca0-46bb-93ed-2cfa0a293d8a	96354fb9-b73c-4661-b003-e90ad0d0f8df	\N	web	/shop?finish=natural&tag=vegan&min_price=10&max_price=100	\N	\N	\N	{"facet": "price", "value": ""}	2026-10-09 05:38:29.691762+00
111	filter_apply	c82a0565-dca0-46bb-93ed-2cfa0a293d8a	96354fb9-b73c-4661-b003-e90ad0d0f8df	\N	web	/shop?finish=natural&tag=vegan	\N	\N	\N	{"facet": "tag", "value": "-vegan"}	2026-10-09 05:38:29.691769+00
112	filter_apply	c82a0565-dca0-46bb-93ed-2cfa0a293d8a	96354fb9-b73c-4661-b003-e90ad0d0f8df	\N	web	/shop?finish=natural	\N	\N	\N	{"facet": "finish", "value": "-natural"}	2026-10-09 05:38:29.69177+00
113	page_view	c0ba766b-8998-425b-bb40-21fc560f38a1	6f6b8ef2-61b7-4633-b70a-659b60f66a7d	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:38:47.609022+00
114	page_view	be75b1e0-b0d1-4a9a-96ef-4e2011f7e56a	d485e4d9-0a6b-47b5-991f-e38cce888fa7	\N	web	/shop	\N	\N	\N	{"title": "Shop all \\u2014 Kali Cosmetics"}	2026-10-09 05:40:44.888995+00
115	page_view	da3d5b38-94e2-4727-b94b-81fc30ebb927	6a7e54fc-6782-4987-a432-af58e275e599	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:40:48.624677+00
116	page_view	fd118e76-2239-409d-97ed-eb8bf273bf3e	67f56cd6-fe23-4500-bd88-fed4b6bc3f25	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:41:24.577076+00
117	page_view	e647e7f9-b744-482e-b1aa-27174ad8e9a3	e0d50b73-433c-4fe2-acf8-9ef674d94717	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:41:25.649001+00
118	page_view	684e4e47-eafc-4a47-aba9-c76f05ee1b78	30704046-71a4-4090-82ed-c7ea86b069c0	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:45:29.863019+00
119	page_view	c6259cf6-1eda-4264-b2f4-830cd69a5cf6	cbaa899b-8ba0-4823-8de0-ae65def50f07	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:47:21.61653+00
120	page_view	d7945014-31f1-4a8f-8b8d-6962402beb7d	886efb47-1db0-4788-8698-793dca736b03	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:47:21.664279+00
121	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	7bc7f522-c230-4e73-9b69-640cb3221903	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:47:25.256791+00
122	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	7bc7f522-c230-4e73-9b69-640cb3221903	\N	web	/account/login	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:47:25.256798+00
123	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	7bc7f522-c230-4e73-9b69-640cb3221903	3	web	/account	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:47:34.317552+00
124	login	d7481a34-6948-4cf1-9845-ce5a946e6954	7bc7f522-c230-4e73-9b69-640cb3221903	3	web	/account	\N	\N	\N	{"method": "google"}	2026-10-09 05:47:34.317557+00
125	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	7bc7f522-c230-4e73-9b69-640cb3221903	3	web	/account/products	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:47:39.590224+00
126	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	7bc7f522-c230-4e73-9b69-640cb3221903	3	web	/account/credits	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:47:39.59023+00
127	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	7bc7f522-c230-4e73-9b69-640cb3221903	3	web	/skin-check	\N	\N	\N	{"title": "Skin Check \\u2014 Kali Cosmetics"}	2026-10-09 05:47:39.59023+00
128	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	7bc7f522-c230-4e73-9b69-640cb3221903	3	web	/account/credits	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:47:47.531252+00
129	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	7bc7f522-c230-4e73-9b69-640cb3221903	3	web	/account/profile	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:47:47.531257+00
130	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	7bc7f522-c230-4e73-9b69-640cb3221903	3	web	/wishlist	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:47:56.30352+00
131	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	7bc7f522-c230-4e73-9b69-640cb3221903	3	web	/shop	\N	\N	\N	{"title": "Shop all \\u2014 Kali Cosmetics"}	2026-10-09 05:48:00.790182+00
132	wishlist_add	d7481a34-6948-4cf1-9845-ce5a946e6954	7bc7f522-c230-4e73-9b69-640cb3221903	3	web	/shop	11	\N	\N	{"product_id": 11}	2026-10-09 05:48:00.790188+00
133	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	7bc7f522-c230-4e73-9b69-640cb3221903	3	web	/wishlist	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:48:06.275684+00
134	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	7bc7f522-c230-4e73-9b69-640cb3221903	3	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:48:09.983452+00
135	page_view	82c4539c-1d9f-47a9-8229-59c41c908f91	763f8bc6-cd2e-4ab5-9ea1-55e5b19a4dec	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 05:55:21.490977+00
136	page_view	b70edc46-242e-4468-b25c-d56a71f90f11	0617fa0a-f4db-42f1-828b-093aadab99d1	\N	web	/collections/face	\N	\N	\N	{"title": "Face makeup \\u2014 Kali Cosmetics"}	2026-10-09 05:55:33.529056+00
139	page_view	83a749cc-d2d2-4b24-b1c0-92539f54d6e2	4a94bb91-6c13-4c7a-9bc5-e844923c1125	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 06:17:02.286452+00
137	page_view	74aea181-d906-47d2-b46d-1aeb7c2bb287	4318f2fb-4f05-4f66-b357-6b2f580ab75b	\N	web	/our-story	\N	\N	\N	{"title": "Not another beauty standard. \\u2014 Kali Cosmetics"}	2026-10-09 06:03:17.339193+00
138	page_view	a562a67d-c8e9-4024-bfb9-1caa2495370c	d5e76b0b-4f48-4c81-b40d-fb2e57de39bd	\N	web	/&	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 06:15:12.640327+00
140	page_view	9795ada5-a670-4036-aa5c-d1f1e384e277	2b686268-67ca-436e-9ae0-9656dae5d3a3	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 06:20:01.729806+00
141	page_view	1c173869-36d9-413f-9b0d-8baf9a733809	13c80cc0-6f62-4978-8315-2e87d42fd959	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 06:26:34.294262+00
142	page_view	b5c50f15-3609-4ffc-b0fb-b71845c5bbb1	5fecf108-54b9-41d7-89d3-5b11bfefe816	\N	web	/try-on	\N	\N	\N	{"title": "Virtual try-on \\u2014 Kali Cosmetics"}	2026-10-09 06:28:16.336823+00
143	try_on_open	b5c50f15-3609-4ffc-b0fb-b71845c5bbb1	5fecf108-54b9-41d7-89d3-5b11bfefe816	\N	web	/try-on	\N	\N	\N	{"studio": true, "embed": false, "product": null}	2026-10-09 06:28:16.336829+00
144	page_view	baaba2fe-3459-4b50-9076-0c434891f65d	40d18a62-d666-4db4-ae8f-7706ab809d4b	\N	web	/faq	\N	\N	\N	{"title": "Frequently asked. \\u2014 Kali Cosmetics"}	2026-10-09 06:34:44.925979+00
145	page_view	83a749cc-d2d2-4b24-b1c0-92539f54d6e2	4a94bb91-6c13-4c7a-9bc5-e844923c1125	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 06:53:24.530651+00
146	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 07:02:09.745527+00
147	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/account	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 07:02:09.745533+00
148	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 07:15:20.21079+00
149	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/account	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 07:31:30.236096+00
150	loyalty_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/account/loyalty	\N	\N	\N	{"tier": "muse", "points": 25, "pending": 0}	2026-10-09 07:31:37.042117+00
151	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/account/loyalty	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 07:31:37.042122+00
152	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/shop	\N	\N	\N	{"title": "Shop all \\u2014 Kali Cosmetics"}	2026-10-09 07:31:37.042122+00
153	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/product/after-dark-lip-colour	\N	\N	\N	{"title": "After Dark Lip Colour \\u2014 Kali Cosmetics"}	2026-10-09 07:31:42.355236+00
154	product_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/product/after-dark-lip-colour	12	\N	2800	{"product_id": 12, "category": "Lips", "value": 28}	2026-10-09 07:31:42.35524+00
155	add_to_cart	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/product/after-dark-lip-colour	12	\N	2800	{"product_id": 12, "sku": "AFTER-DARK-LIP-COLOUR-01", "shade": "#8f183d", "quantity": 1, "value": 28}	2026-10-09 07:31:42.355241+00
156	begin_checkout	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/checkout	\N	\N	3824	{"value": 38.24, "items": 1}	2026-10-09 07:31:42.355241+00
157	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/checkout	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 07:31:42.355242+00
158	page_view	muzly6ay-cwe82vim04-b94llg	mv0o1jox-ybkfb6amhv-ov6ns1	3	android	/	\N	\N	\N	{}	2026-10-09 07:50:58.233626+00
159	push_open	muzly6ay-cwe82vim04-b94llg	mv0o1jox-ybkfb6amhv-ov6ns1	3	android	\N	\N	\N	\N	{"kind": "announcement", "route": "/"}	2026-10-09 07:50:58.233644+00
160	page_view	9affbbac-d4ba-4fc2-b914-c497a24708a4	018b8824-87bd-469c-ba18-df95a1ddc48e	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 08:02:25.865584+00
161	page_view	04a3fea0-8666-4917-8923-65806f243202	6217d9bd-fefe-43f6-9d05-2d74fe7730e9	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 08:18:28.084359+00
162	page_view	4cea4e77-cf99-4084-a874-b230383de18e	20d022ae-93ad-4b62-af68-88b8a66893ec	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 08:20:23.151564+00
163	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	49c8977b-db9a-4289-8e7a-0a3bb15eceed	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:02:54.014248+00
164	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	49c8977b-db9a-4289-8e7a-0a3bb15eceed	\N	web	/account/login	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:02:58.549023+00
165	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	49c8977b-db9a-4289-8e7a-0a3bb15eceed	5	web	/account	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:03:02.874989+00
166	sign_up	9864307d-d1a9-4a9b-828f-028573f2eed3	49c8977b-db9a-4289-8e7a-0a3bb15eceed	5	web	/account	\N	\N	\N	{"method": "google"}	2026-10-09 09:03:02.874995+00
167	loyalty_view	9864307d-d1a9-4a9b-828f-028573f2eed3	49c8977b-db9a-4289-8e7a-0a3bb15eceed	5	web	/account/loyalty	\N	\N	\N	{"tier": "muse", "points": 25, "pending": 0}	2026-10-09 09:03:17.148143+00
168	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	49c8977b-db9a-4289-8e7a-0a3bb15eceed	5	web	/account/loyalty	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:03:17.148148+00
169	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	49c8977b-db9a-4289-8e7a-0a3bb15eceed	5	web	/account	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:04:09.849199+00
170	currency_change	9864307d-d1a9-4a9b-828f-028573f2eed3	49c8977b-db9a-4289-8e7a-0a3bb15eceed	5	web	/account	\N	\N	\N	{"from": "USD", "to": "PKR"}	2026-10-09 09:16:43.88785+00
171	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	49c8977b-db9a-4289-8e7a-0a3bb15eceed	5	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:16:43.887856+00
172	theme_change	9864307d-d1a9-4a9b-828f-028573f2eed3	49c8977b-db9a-4289-8e7a-0a3bb15eceed	5	web	/	\N	\N	\N	{"from": "system", "to": "light"}	2026-10-09 09:17:00.38335+00
173	theme_change	9864307d-d1a9-4a9b-828f-028573f2eed3	49c8977b-db9a-4289-8e7a-0a3bb15eceed	5	web	/	\N	\N	\N	{"from": "light", "to": "dark"}	2026-10-09 09:17:06.109712+00
174	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:24:48.490994+00
175	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/account	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:24:48.491+00
176	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:24:57.536354+00
177	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	\N	web	/account/login	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:24:57.53636+00
178	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/account	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:25:14.065797+00
179	login	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	3	web	/account	\N	\N	\N	{"method": "google"}	2026-10-09 09:25:14.065804+00
180	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:25:26.490618+00
181	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	\N	web	/account/login	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:25:26.490624+00
182	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:29:23.49658+00
183	page_view	d7481a34-6948-4cf1-9845-ce5a946e6954	43048d35-dfc1-42ed-ad8c-9fbd3d49d2f5	\N	web	/account/login	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:29:23.496587+00
184	page_view	cd021776-d117-4322-9a59-e3e07491b36c	6b0063dc-9aef-4381-98f8-0888335b73b4	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 09:59:28.756655+00
185	page_view	mv0ut6t9-yu02l7b7ga-i0msl2	mv0uslo2-t1nupuvl-ujmd42	\N	android	/	\N	\N	\N	{}	2026-10-09 11:00:24.827875+00
186	push_permission	mv0ut6t9-yu02l7b7ga-i0msl2	mv0uslo2-t1nupuvl-ujmd42	\N	android	\N	\N	\N	\N	{"status": "granted", "source": "launch"}	2026-10-09 11:00:37.857563+00
187	push_register_failed	mv0ut6t9-yu02l7b7ga-i0msl2	mv0uslo2-t1nupuvl-ujmd42	\N	android	\N	\N	\N	\N	{"message": "Fetching the token failed: java.util.concurrent.ExecutionException: java.io.IOException: SERVICE_NOT_AVAILABLE"}	2026-10-09 11:00:37.857567+00
188	push_register_failed	mv0ut6t9-yu02l7b7ga-i0msl2	mv0uslo2-t1nupuvl-ujmd42	\N	android	\N	\N	\N	\N	{"message": "Fetching the token failed: java.util.concurrent.ExecutionException: java.io.IOException: SERVICE_NOT_AVAILABLE"}	2026-10-09 11:00:37.857568+00
189	page_view	mv0ut6t9-yu02l7b7ga-i0msl2	mv0uslo2-t1nupuvl-ujmd42	\N	android	/account	\N	\N	\N	{}	2026-10-09 11:01:20.799533+00
190	page_view	mv0ut6t9-yu02l7b7ga-i0msl2	mv0uslo2-t1nupuvl-ujmd42	\N	android	/login	\N	\N	\N	{}	2026-10-09 11:01:20.799539+00
191	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/pos	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 11:07:19.570022+00
192	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/account	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 11:07:19.570028+00
193	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/account/inbox	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 11:07:23.948214+00
194	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 11:11:20.5492+00
195	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	\N	web	/account/login	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 11:11:24.610682+00
196	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/account	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 11:11:31.143952+00
197	login	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/account	\N	\N	\N	{"method": "google"}	2026-10-09 11:11:31.143958+00
198	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/account/profile	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 11:11:42.773821+00
199	page_view	9df32f46-a479-4822-a885-e46f2b611a91	b4b45f4a-f76c-450f-8a5f-883b16824082	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 11:16:19.584745+00
200	page_view	mv0ut6t9-yu02l7b7ga-i0msl2	mv0veagi-71p44mlis9-y52qp0	\N	android	/	\N	\N	\N	{}	2026-10-09 11:16:47.967605+00
201	page_view	mv0ut6t9-yu02l7b7ga-i0msl2	mv0veagi-71p44mlis9-y52qp0	\N	android	/account	\N	\N	\N	{}	2026-10-09 11:16:51.815699+00
202	page_view	mv0ut6t9-yu02l7b7ga-i0msl2	mv0veagi-71p44mlis9-y52qp0	\N	android	/login	\N	\N	\N	{}	2026-10-09 11:16:51.815705+00
203	page_view	mv0ut6t9-yu02l7b7ga-i0msl2	mv0veagi-71p44mlis9-y52qp0	\N	android	/account	\N	\N	\N	{}	2026-10-09 11:17:07.981706+00
204	page_view	mv0ut6t9-yu02l7b7ga-i0msl2	mv0veagi-71p44mlis9-y52qp0	\N	android	/	\N	\N	\N	{}	2026-10-09 11:17:07.981713+00
205	page_view	mv0ut6t9-yu02l7b7ga-i0msl2	mv0veagi-71p44mlis9-y52qp0	\N	android	/journal/getting-ready-is-the-event	\N	\N	\N	{}	2026-10-09 11:17:13.102961+00
206	page_view	9df32f46-a479-4822-a885-e46f2b611a91	9f814bf3-5e98-4bd7-a730-54b36f9a369c	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 11:18:06.713+00
207	page_view	mv0vlw2g-dqjvqh0tjb-qifcz3	mv0vlvzu-pwc4dwktd5-ouocv1	\N	android	/	\N	\N	\N	{}	2026-10-09 11:22:42.484747+00
208	push_permission	mv0vlw2g-dqjvqh0tjb-qifcz3	mv0vlvzu-pwc4dwktd5-ouocv1	\N	android	\N	\N	\N	\N	{"status": "granted", "source": "launch"}	2026-10-09 11:22:49.635527+00
209	page_view	mv0vlw2g-dqjvqh0tjb-qifcz3	mv0vlvzu-pwc4dwktd5-ouocv1	\N	android	/account	\N	\N	\N	{}	2026-10-09 11:22:49.635534+00
210	push_register_failed	mv0vlw2g-dqjvqh0tjb-qifcz3	mv0vlvzu-pwc4dwktd5-ouocv1	\N	android	\N	\N	\N	\N	{"message": "Internal Server Error"}	2026-10-09 11:22:49.635535+00
211	page_view	mv0vlw2g-dqjvqh0tjb-qifcz3	mv0vlvzu-pwc4dwktd5-ouocv1	\N	android	/login	\N	\N	\N	{}	2026-10-09 11:22:49.635536+00
212	page_view	mv0vlw2g-dqjvqh0tjb-qifcz3	mv0vlvzu-pwc4dwktd5-ouocv1	5	android	/google-return	\N	\N	\N	{}	2026-10-09 11:23:05.688094+00
213	page_view	mv0vlw2g-dqjvqh0tjb-qifcz3	mv0vlvzu-pwc4dwktd5-ouocv1	5	android	/account	\N	\N	\N	{}	2026-10-09 11:23:10.957437+00
214	page_view	mv0vlw2g-dqjvqh0tjb-qifcz3	mv0vlvzu-pwc4dwktd5-ouocv1	5	android	/pos	\N	\N	\N	{}	2026-10-09 11:23:40.903971+00
215	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 11:56:42.132338+00
216	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/our-story	\N	\N	\N	{"title": "Not another beauty standard. \\u2014 Kali Cosmetics"}	2026-10-09 11:56:52.510587+00
217	page_view	66b4b397-c333-48bc-85c7-01b8a11e2721	9abf19d6-af87-4e1f-89c5-fbfdc6bdc140	\N	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 12:02:16.902319+00
218	page_view	mv0x49bd-wk4q7k4bl5-k19myl	mv0x3txc-c6aly521ve-ic7g2n	\N	android	/	\N	\N	\N	{}	2026-10-09 12:04:59.648932+00
219	push_permission	mv0x49bd-wk4q7k4bl5-k19myl	mv0x3txc-c6aly521ve-ic7g2n	\N	android	\N	\N	\N	\N	{"status": "granted", "source": "launch"}	2026-10-09 12:05:07.584689+00
220	page_view	mv0x49bd-wk4q7k4bl5-k19myl	mv0x3txc-c6aly521ve-ic7g2n	\N	android	/account	\N	\N	\N	{}	2026-10-09 12:05:07.584694+00
221	page_view	mv0x49bd-wk4q7k4bl5-k19myl	mv0x3txc-c6aly521ve-ic7g2n	\N	android	/login	\N	\N	\N	{}	2026-10-09 12:05:07.584694+00
222	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/account	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 12:05:17.10357+00
223	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/our-story	\N	\N	\N	{"title": "Not another beauty standard. \\u2014 Kali Cosmetics"}	2026-10-09 12:05:17.103576+00
224	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 12:05:17.103577+00
225	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/account/profile	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 12:05:19.001036+00
226	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/account	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 12:05:19.001043+00
232	page_view	mv0x49bd-wk4q7k4bl5-k19myl	mv0x3txc-c6aly521ve-ic7g2n	5	android	/google-return	\N	\N	\N	{}	2026-10-09 12:06:17.857979+00
227	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 12:05:23.032726+00
228	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/account/inbox	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 12:05:23.032732+00
229	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/account	\N	\N	\N	{"title": ""}	2026-10-09 12:05:23.032732+00
230	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/pos	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 12:05:23.032733+00
231	page_view	9864307d-d1a9-4a9b-828f-028573f2eed3	0ec5a865-e166-411c-93c8-3542c06c51b3	5	web	/pos	\N	\N	\N	{"title": "Kali Cosmetics \\u2014 High-performance colour and skin-first formulas."}	2026-10-09 12:05:27.211263+00
234	page_view	mv0x49bd-wk4q7k4bl5-k19myl	mv0x3txc-c6aly521ve-ic7g2n	5	android	/pos-scanner	\N	\N	\N	{}	2026-10-09 12:06:28.541102+00
233	page_view	mv0x49bd-wk4q7k4bl5-k19myl	mv0x3txc-c6aly521ve-ic7g2n	5	android	/account	\N	\N	\N	{}	2026-10-09 12:06:23.133061+00
\.


--
-- Data for Name: announcements; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.announcements (id, slug, placement, text, route, bg_hex, text_hex, accent_hex, sort, active, starts_at, ends_at, updated_at) FROM stdin;
1	free-shipping	bar	Complimentary shipping on orders $60+	/shipping	#41152f	#ffffff	#e53255	0	t	\N	\N	2026-10-08 07:40:35.304821+00
2	after-dark-live	bar	NEW · THE AFTER DARK COLLECTION HAS ARRIVED	/collections/new	#41152f	#ffffff	#e53255	1	t	\N	\N	2026-10-08 07:40:35.304827+00
3	ticker-vegan	ticker	VEGAN FORMULAS	\N	#f1b7c4	#171214	#e53255	0	t	\N	\N	2026-10-08 07:40:35.30634+00
4	ticker-skin-first	ticker	SKIN-FIRST MAKEUP	\N	#f1b7c4	#171214	#e53255	1	t	\N	\N	2026-10-08 07:40:35.306344+00
5	ticker-cruelty-free	ticker	NEVER TESTED ON ANIMALS	\N	#f1b7c4	#171214	#e53255	2	t	\N	\N	2026-10-08 07:40:35.306345+00
6	ticker-pigment	ticker	HIGH-PAYOFF PIGMENT	\N	#f1b7c4	#171214	#e53255	3	t	\N	\N	2026-10-08 07:40:35.306346+00
\.


--
-- Data for Name: app_settings; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.app_settings (id, key, value, "group", updated_at) FROM stdin;
1	theme	{"colors": {"ink": "#171214", "plum": "#41152f", "lacquer": "#e53255", "powder": "#f1b7c4", "ivory": "#f4efe9", "paper": "#fbf9f6", "metal": "#c7c0b9", "line": "rgba(23,18,20,0.18)", "muted": "#6d6266", "onDark": "#ffffff"}, "fonts": {"display": "fraunces", "sans": "geist"}, "motion": {"fast": 180, "base": 250, "slow": 400, "drawer": 420, "easing": [0.7, 0, 0.2, 1]}, "tones": {"porcelain": {"field": "#e7d0be", "halo": ["#f4e7dc"], "haloKind": "solid"}, "berry": {"field": "#d9a4af", "halo": ["#9f2447"], "haloKind": "solid"}, "ink": {"field": "#d6d2cd", "halo": ["#262124"], "haloKind": "solid"}, "carbon": {"field": "#d6d2cd", "halo": ["#262124"], "haloKind": "solid"}, "chrome": {"field": "#d6d4d0", "halo": ["#f8f7f4", "#8a8582", "#edebe7"], "haloKind": "linear", "haloAngle": 135}, "coral": {"field": "#e2b09f", "halo": ["#e2686a"], "haloKind": "solid"}, "milk": {"field": "#e8e1d7", "halo": ["#fbf8f1"], "haloKind": "solid"}, "blush": {"field": "#e8cbd0", "halo": ["#bf6f86"], "haloKind": "solid"}}, "shapes": {"bottle": {"w": 96, "h": 190, "radii": [9, 9, 21, 21], "bodyKind": "linear", "body": ["#b99175", "#e1bc9e", "#8e664e"], "bodyStops": [0, 0.45, 1], "labelY": 0.55, "cap": {"w": 68, "h": 47, "dy": -44, "radii": [8, 8, 2, 2], "kind": "linear", "fill": ["#171214", "#5b5054", "#171214"]}}, "stick": {"w": 74, "h": 190, "radii": [4, 4, 12, 12], "bodyKind": "linear", "body": ["#2b2024", "#5a484f", "#180f12"], "bodyStops": [0, 0.45, 1], "labelY": 0.55, "cap": {"w": 46, "h": 70, "dy": -58, "radii": [22, 22, 2, 2], "kind": "solid", "fill": ["#8f183d"]}}, "tube": {"w": 64, "h": 230, "radii": [28, 28, 28, 28], "bodyKind": "linear", "body": ["#2b2024", "#5a484f", "#180f12"], "bodyStops": [0, 0.45, 1], "labelY": 0.6, "cap": {"w": 66, "h": 55, "dy": -1, "radii": [28, 28, 0, 0], "kind": "none", "fill": [], "strokeBottom": "#85777d"}}, "jar": {"w": 150, "h": 90, "radii": [25, 25, 35, 35], "bodyKind": "linear", "body": ["#a65670", "#dd98ad", "#74334b"], "bodyStops": [0, 0.5, 1], "labelY": 0.5, "cap": {"w": 154, "h": 38, "dy": -33, "radii": [22, 22, 5, 5], "kind": "solid", "fill": ["#2d2226"]}}, "compact": {"w": 160, "h": 160, "radii": [80, 80, 80, 80], "bodyKind": "radial", "body": ["#fa9aa1", "#bf4755", "#722231"], "bodyStops": [0, 0.58, 1], "bodyCenter": [0.35, 0.3], "labelY": 0.5}, "dropper": {"w": 82, "h": 175, "radii": [12, 12, 26, 26], "bodyKind": "linear", "body": ["rgba(255,255,255,0.45)", "#f7f4ef", "rgba(120,120,120,0.35)"], "bodyStops": [0, 0.5, 1], "stroke": {"color": "rgba(60,60,60,0.24)", "width": 1}, "labelOnLight": true, "labelY": 0.58, "cap": {"w": 52, "h": 80, "dy": -71, "radii": [20, 20, 5, 5], "kind": "linear", "fill": ["#262124", "#695b61", "#171214"]}}}}	theme	2026-10-08 07:40:35.308027+00
2	flags	{"cod_enabled": true, "stripe_enabled": true, "wishlist_enabled": true, "reviews_enabled": true, "shade_finder_enabled": true, "stores_enabled": true, "journal_enabled": true, "guest_checkout": true, "newsletter_enabled": true, "haptics": true, "show_style_guide": false, "analytics_enabled": true, "announce_offers": true, "announce_products": true, "skin_check_enabled": true, "authenticity_enabled": true}	flags	2026-10-08 07:40:35.30803+00
3	commerce	{"currency": "USD", "symbol": "$", "locale": "en-US", "free_shipping_threshold": 60.0, "shipping_flat": 8.0, "tax_rate": 0.08, "max_quantity": 20}	commerce	2026-10-08 07:40:35.308031+00
4	shipping	{"methods": [{"key": "standard", "label": "Standard delivery", "detail": "3-5 business days", "available": true}, {"key": "express", "label": "Express delivery", "detail": "1-2 business days", "available": false, "unavailable_note": "Express is not available for this destination yet."}]}	shipping	2026-10-08 07:40:35.308031+00
5	tabs	[{"key": "index", "label": "Home"}, {"key": "shop", "label": "Shop"}, {"key": "shade-finder", "label": "Shade"}, {"key": "wishlist", "label": "Saved"}, {"key": "account", "label": "Account"}]	tabs	2026-10-08 07:40:35.308031+00
6	nav	{"primary": [{"label": "Shop", "route": "/shop"}, {"label": "New", "route": "/collections/new"}, {"label": "Bestsellers", "route": "/collections/bestsellers"}, {"label": "Shade Passport", "route": "/shade-passport"}, {"label": "Our story", "route": "/our-story"}, {"label": "Journal", "route": "/journal"}], "footer": [{"title": "Shop", "links": [{"label": "All products", "route": "/shop"}, {"label": "Face", "route": "/collections/face"}, {"label": "Lips", "route": "/collections/lips"}, {"label": "Eyes", "route": "/collections/eyes"}, {"label": "Skin", "route": "/collections/skin"}]}, {"title": "Discover", "links": [{"label": "Our story", "route": "/our-story"}, {"label": "Ingredients", "route": "/ingredients"}, {"label": "Responsibility", "route": "/sustainability"}, {"label": "Journal", "route": "/journal"}, {"label": "Stockists", "route": "/stores"}]}, {"title": "Help", "links": [{"label": "Contact", "route": "/contact"}, {"label": "FAQs", "route": "/faq"}, {"label": "Shipping", "route": "/shipping"}, {"label": "Returns", "route": "/returns"}, {"label": "Track order", "route": "/account/orders"}]}, {"title": "Legal", "links": [{"label": "Privacy", "route": "/privacy"}, {"label": "Terms", "route": "/terms"}, {"label": "Accessibility", "route": "/accessibility"}]}]}	nav	2026-10-08 07:40:35.308032+00
7	links	{"support_email": "hello@kalicosmetics.com", "privacy_email": "privacy@kalicosmetics.com", "accessibility_email": "accessibility@kalicosmetics.com", "social": [{"label": "Instagram", "url": "https://instagram.com"}, {"label": "TikTok", "url": "https://tiktok.com"}, {"label": "Pinterest", "url": "https://pinterest.com"}], "copyright": "(c) 2026 Kali Cosmetics"}	links	2026-10-08 07:40:35.308033+00
8	search	{"placeholder": "Try 'lip colour'", "popular": ["Serum", "Foundation", "Red lip"], "empty_title": "No results", "empty_body": "Try a different word, or browse the full edit."}	search	2026-10-08 07:40:35.308033+00
9	strings	{"brand_name": "Kali Cosmetics", "wordmark": "KALI", "wordmark_sub": "COSMETICS", "cart_title": "Your bag", "cart_empty_title": "Your bag is empty", "cart_empty_body": "Nothing saved yet. Start with the edit.", "cart_empty_cta": "Start shopping", "cart_device_note": "Your bag is saved on this device.", "cart_free_shipping_unlocked": "You unlocked complimentary shipping.", "cart_free_shipping_remaining": "{amount} away from complimentary shipping.", "add_to_bag": "Add to bag", "added_to_bag": "Added to your bag", "quick_add": "Quick add", "checkout_cta": "Checkout securely", "view_full_bag": "View full bag", "wishlist_title": "Your wishlist", "wishlist_empty_title": "Nothing saved yet", "wishlist_empty_body": "Tap the heart on anything you want to come back to.", "wishlist_guest_title": "Sign in to keep your edit", "wishlist_guest_body": "Members keep their wishlist synced across devices.", "orders_empty_title": "No orders yet", "orders_empty_body": "When you order, it will appear here.", "products_empty_title": "No products in this edit yet", "products_empty_body": "Clear your filters to see everything.", "clear_filters": "Clear filters", "error_title": "Something went wrong", "error_body": "We could not load this. Try again.", "retry": "Try again", "offline_title": "Offline", "offline_chip": "Offline - showing saved content", "offline_mutation_blocked": "You are offline. Reconnect to change your bag.", "session_expired": "Your session expired. Sign in to continue.", "guest_order_note": "Your confirmation was emailed to {email}. Sign in to track this order.", "cod_label": "Cash on delivery", "cod_detail": "Pay when your order arrives.", "card_label": "Card", "card_detail": "Visa, Mastercard, Amex.", "card_unavailable_expo_go": "Card payment needs a development build. Running in Expo Go.", "card_unavailable_backend": "Card payment is temporarily unavailable.", "confirming_payment": "Confirming your payment...", "order_placed": "It's yours.", "sign_in": "Sign in", "create_account": "Create an account", "sign_out": "Sign out", "forgot_password": "Forgot password?", "account_guest_title": "Your edit, your shades, your history.", "account_guest_body": "Members receive early access, faster checkout and personal shade notes.", "not_found_title": "This page left the party.", "not_found_body": "The link may be old, or the product has moved.", "not_found_cta": "Return home", "shipping_free": "Complimentary", "sort_label": "Sort", "filter_all": "All"}	strings	2026-10-08 07:40:35.308033+00
10	payments	{"methods": [{"key": "cod", "label": "Cash on delivery"}, {"key": "card", "label": "Card"}]}	payments	2026-10-08 07:40:35.308034+00
11	shade_finder	{"questions": [{"key": "sun_reaction", "question": "How does your skin react to the sun?", "options": [{"value": "burn-easily", "label": "I burn easily"}, {"value": "burn-then-tan", "label": "I burn, then tan"}, {"value": "tan-gradually", "label": "I tan gradually"}, {"value": "tan-deeply", "label": "I tan deeply"}]}, {"key": "jewelry", "question": "Which jewellery makes you feel brightest?", "options": [{"value": "silver", "label": "Silver"}, {"value": "gold", "label": "Gold"}, {"value": "both", "label": "Both work"}, {"value": "unsure", "label": "I never notice"}]}, {"key": "finish", "question": "What finish feels most like you?", "options": [{"value": "natural-satin", "label": "Natural satin"}, {"value": "fresh-glow", "label": "Fresh glow"}, {"value": "soft-matte", "label": "Soft matte"}, {"value": "barely-there", "label": "Barely there"}]}], "eyebrow": "KALI SHADE FINDER", "intro": "Choose the answer that feels closest. There are no wrong ones.", "result_eyebrow": "YOUR KALI SHADE PROFILE", "restart": "Start again"}	shade_finder	2026-10-08 07:40:35.308034+00
12	product.perks	["Free shipping $60+", "30-day returns", "Vegan formula"]	product	2026-10-08 07:40:35.308035+00
13	returns	{"window_days": 30}	returns	2026-10-08 07:40:35.308035+00
14	loyalty	{"enabled": true, "program_name": "Kali Circle", "points_per_dollar": 1, "redeem_step": 100, "redeem_value": 5.0, "max_redeem_ratio": 0.5, "referral_reward_points": 500, "referee_discount_percent": 15, "tiers": [{"key": "muse", "name": "Muse", "min_spend": 0, "multiplier": 1.0, "perks": ["1 point per $1", "Birthday gift"]}, {"key": "icon", "name": "Icon", "min_spend": 250, "multiplier": 1.25, "perks": ["1.25 points per $1", "Early access to launches"]}, {"key": "legend", "name": "Legend", "min_spend": 600, "multiplier": 1.5, "perks": ["1.5 points per $1", "Free express shipping", "Private shade consultations"]}], "earn_actions": [{"key": "signup", "points": 25, "label": "Create an account", "icon": "account"}, {"key": "review", "points": 35, "label": "Write a review", "icon": "star"}, {"key": "review_photo", "points": 50, "label": "Write a review with a photo", "icon": "camera"}, {"key": "newsletter", "points": 25, "label": "Sign up for emails", "icon": "mail"}, {"key": "big_order", "points": 25, "threshold": 100, "label": "Spend $100+ in one order", "icon": "bag"}, {"key": "instagram", "points": 20, "label": "Follow us on Instagram", "icon": "instagram", "kind": "social"}, {"key": "tiktok", "points": 20, "label": "Follow us on TikTok", "icon": "tiktok", "kind": "social"}, {"key": "facebook", "points": 20, "label": "Share Kali on Facebook", "icon": "facebook", "kind": "social", "url": "https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fkalicosmetics.com"}]}	loyalty	2026-10-08 07:40:35.308035+00
15	gift_cards	{"enabled": true, "digital": true, "physical": true, "amounts": [25, 50, 75, 100, 150], "custom": true, "min": 10, "max": 500, "physical_ships_free": true, "expires_months": null, "image_url": "/media/brand/kali-mark.png", "headline": "The Kali gift card", "description": "Let them choose their shade. Sent by email in minutes, or as a printed card in the post."}	gift_cards	2026-10-08 07:40:35.308036+00
16	membership	{"enabled": true, "name": "Kali Circle VIP", "price": 49, "period_days": 365, "discount_percent": 10, "free_shipping": true, "points_multiplier": 2.0, "tagline": "Ten percent off every order, free shipping and double points, all year.", "perks": ["10% off every order", "Free shipping on every order", "Double Kali Circle points", "Early access to launches", "A birthday gift from us"]}	membership	2026-10-08 07:40:35.308036+00
17	ai_tryon	{"enabled": true, "require_login": true, "daily_limit": 5, "guest_daily_limit": 2, "keep_days": 7, "model_id": "28aeddf8-bd19-4803-80fc-79602d1a9989", "prompts": {"bag": "The woman from the first image carrying the handbag from the second image, held naturally on her shoulder or in her hand.", "necklace": "The woman from the first image wearing the necklace from the second image around her neck.", "earrings": "The woman from the first image wearing the earrings from the second image in her ears.", "ring": "The person from the first image wearing the ring from the second image on a finger of the visible hand.", "bracelet": "The person from the first image wearing the bracelet or bangles from the second image on the wrist.", "anklet": "The person from the first image wearing the anklet from the second image around the ankle.", "headpiece": "The woman from the first image wearing the hair jewellery from the second image on her head, placed as it is traditionally worn.", "jewellery_set": "The woman from the first image wearing the complete jewellery set from the second image: every piece in its place."}, "prompt_suffix": "Keep her face, expression, hair, skin tone, body, pose, clothing, background and lighting exactly as in the first image. The {item} must match the second image exactly in design, colour, material and proportions, at a realistic size. Photorealistic, natural shadows and reflections, no other changes, no added text.", "tips": {"bag": "A photo of you standing, from the knees up, works best.", "necklace": "A clear photo of your face and neck, with your neckline visible.", "earrings": "A clear photo of your face with your ears visible (hair tucked back).", "ring": "A close photo of your hand, fingers relaxed and well lit.", "bracelet": "A close photo of your wrist and hand.", "anklet": "A photo of your foot and ankle.", "headpiece": "A clear photo of your face and hairline.", "jewellery_set": "A clear photo of your face, neck and shoulders, with your ears visible."}}	ai_tryon	2026-10-08 07:40:35.308037+00
18	skin_check	{"categories": ["Skin", "Skincare", "Skin care"]}	skin_check	2026-10-08 07:40:35.308037+00
19	whatsapp	{"enabled": true, "number": "", "prefill": "Hi Kali! I have a question.", "product_prefill": "Hi Kali! I have a question about {product}: {url}", "advisor": true, "daily_reply_limit": 40, "welcome": "Hi, this is Kali Cosmetics. Ask me about products, shades or your order, or pick an option. Reply STOP at any time to stop messages.", "handoff": "Thanks. Someone from our team will reply here as soon as they can.", "order_updates": true, "templates": {"confirmed": "order_confirmed", "shipped": "order_shipped", "delivered": "order_delivered"}, "template_language": "en", "default_country_code": ""}	whatsapp	2026-10-08 07:40:35.308038+00
20	authenticity	{"suspicious_after": 5}	authenticity	2026-10-08 07:40:35.308038+00
21	minis	{"enabled": true, "credit_days": 60, "code_prefix": "FULL"}	minis	2026-10-08 07:40:35.308039+00
22	cart_recovery	{"enabled": true, "first_delay_hours": 2, "second_delay_hours": 24, "max_reminders": 2, "second_discount_percent": 10}	cart_recovery	2026-10-08 07:40:35.308039+00
23	i18n	{"default_locale": "en", "locales": [{"code": "en", "label": "English", "dir": "ltr"}, {"code": "fr", "label": "Fran\\u00e7ais", "dir": "ltr"}, {"code": "ar", "label": "\\u0627\\u0644\\u0639\\u0631\\u0628\\u064a\\u0629", "dir": "rtl"}]}	i18n	2026-10-08 07:40:35.308039+00
24	currency	{"base": "USD", "currencies": [{"code": "USD", "symbol": "$", "rate": 1.0, "locale": "en-US"}, {"code": "EUR", "symbol": "\\u20ac", "rate": 0.92, "locale": "fr-FR"}, {"code": "GBP", "symbol": "\\u00a3", "rate": 0.79, "locale": "en-GB"}, {"code": "AED", "symbol": "AED", "rate": 3.67, "locale": "ar-AE"}, {"code": "PKR", "symbol": "Rs", "rate": 278.0, "locale": "en-PK"}]}	currency	2026-10-08 07:40:35.30804+00
25	home.rails	[{"key": "edit", "eyebrow": "THE EDIT", "title": "Kali essentials", "route": "/shop", "source": "featured", "limit": 8}, {"key": "new", "eyebrow": "JUST LANDED", "title": "Fresh from Kali", "route": "/collections/new", "source": "new", "limit": 8}, {"key": "best", "eyebrow": "MOST WANTED", "title": "Bestsellers", "route": "/collections/bestsellers", "source": "bestsellers", "limit": 8}]	home	2026-10-08 07:40:35.30804+00
26	version	{"min_supported": "1.0.0", "latest": "1.0.0", "update_url": "", "force": false}	version	2026-10-08 07:40:35.308041+00
27	content.version	1	content	2026-10-08 07:40:35.308041+00
\.


--
-- Data for Name: auth_batches; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.auth_batches (id, product_id, variant_id, batch_code, manufactured_on, expires_on, note, status, created_by, created_at) FROM stdin;
\.


--
-- Data for Name: auth_codes; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.auth_codes (id, code, batch_id, status, scan_count, first_scanned_at, last_scanned_at, registered_user_id, registered_at, opened_on) FROM stdin;
\.


--
-- Data for Name: auth_scans; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.auth_scans (id, code_id, raw_code, visitor, user_id, result, created_at) FROM stdin;
\.


--
-- Data for Name: banners; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.banners (id, slug, placement, eyebrow, headline, subhead, cta_label, cta_route, cta_label_2, cta_route_2, duration_ms, bg_hex, text_hex, accent_hex, image_url, blurhash, tone, shape, sort, active, starts_at, ends_at, updated_at) FROM stdin;
1	after-dark-hero	home_hero	NEW · AFTER DARK 01	Make your own rules.	Uncompromising colour and skin-first formulas, made for every version of you.	Shop the collection	/collections/new	Meet Kali	/our-story	6000	#f1b7c4	#171214	#e53255	/media/campaigns/kali-after-dark-hero.png	\N	berry	stick	0	t	\N	\N	2026-10-08 07:40:35.311342+00
2	point-of-view	home_hero	OUR POINT OF VIEW	Beauty should feel like expression, never correction.	We make performance-driven beauty that works with your face, your skin and your mood - never against them.	Our story	/our-story	\N	\N	7000	#41152f	#ffffff	#f1b7c4	/media/campaigns/kali-point-of-view-hero.png	\N	chrome	dropper	1	t	\N	\N	2026-10-08 07:40:35.311345+00
3	getting-ready	home_hero	COVER STORY · 8 MIN READ	Getting ready is not the before. It is the event.	Five artists on the private ritual, public performance and pure pleasure of putting on a face.	Read the story	/journal/getting-ready-is-the-event	\N	\N	6500	#e53255	#ffffff	#f1b7c4	/media/campaigns/kali-getting-ready-hero.png	\N	coral	compact	2	t	\N	\N	2026-10-08 07:40:35.311346+00
4	shade-finder-banner	shop_banner	NOT SURE WHERE TO START?	Find your undertone, then break the rules.	\N	Start shade finder	/shade-finder	\N	\N	6000	#e53255	#ffffff	#f1b7c4	\N	\N	porcelain	bottle	0	t	\N	\N	2026-10-08 07:40:35.313065+00
\.


--
-- Data for Name: branches; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.branches (id, code, name, address, active, is_online_source, created_at) FROM stdin;
1	main	Khanpur	Model Town Khanpur	t	t	2026-10-09 06:34:14.095347+00
2	ryk	RYK	\N	t	f	2026-10-09 07:11:32.681101+00
\.


--
-- Data for Name: brands; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.brands (id, slug, name, tagline, story, logo_url, origin, website, is_own, bg_hex, text_hex, accent_hex, image_url, blurhash, tone, shape, sort, active, starts_at, ends_at, updated_at) FROM stdin;
1	kali	Kali Cosmetics	Our own label: formulated, tested and made by Kali.	Kali Cosmetics is our own label. Every formula is developed and tested by our team, made in small batches and priced honestly, with shades built for every skin tone.	/media/brand/kali-mark.png	\N	\N	t	#41152f	#ffffff	#e53255	/media/brand/kali-founder-story.png	\N	\N	\N	0	t	\N	\N	2026-10-08 07:40:32.059071+00
\.


--
-- Data for Name: cart_adjustments; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.cart_adjustments (id, cart_key, discount_code_id, gift_card_id, points) FROM stdin;
\.


--
-- Data for Name: cart_items; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.cart_items (id, cart_key, product_id, variant_id, shade, quantity, meta) FROM stdin;
1	user:2	14	48	Default	2	\N
2	user:3	12	42	#8f183d	1	\N
\.


--
-- Data for Name: cart_meta; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.cart_meta (id, cart_key, email, user_id, updated_at, reminders_sent, last_reminded_at, recovered_at, restore_token, opted_out) FROM stdin;
1	guest-4bc4247f-0d1a-40e7-8fdb-66455147dda7	\N	\N	2026-10-08 10:32:30.819524+00	0	\N	\N	FSTAAY6KpRvbbMxk3qW1MZ3h59iy6JVr	f
2	user:3	jamshoaibanwar0033@gmail.com	3	2026-10-09 07:31:42.725965+00	1	2026-10-09 09:58:56.994746+00	\N	hAQQsLRfqZ9fEGRb1wpGdTKTCREcZfcz	f
\.


--
-- Data for Name: categories; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.categories (id, slug, name, tagline, cta_label, route, bg_hex, text_hex, accent_hex, image_url, blurhash, tone, shape, sort, active, starts_at, ends_at, updated_at) FROM stdin;
1	lips	Lips	COLOUR WITHOUT CAUTION	Shop lips	/collections/lips	#9d173d	#ffffff	#f1b7c4	/media/categories/lips.webp	\N	berry	stick	0	t	\N	\N	2026-10-08 07:40:35.314537+00
2	face	Face	REAL SKIN. BETTER LIGHT.	Shop face	/collections/face	#c98d73	#171214	#e53255	/media/categories/face.webp	\N	porcelain	bottle	1	t	\N	\N	2026-10-08 07:40:35.314541+00
3	eyes	Eyes	THE LOOK STARTS HERE	Shop eyes	/collections/eyes	#171214	#f1b7c4	#e53255	/media/categories/eyes.webp	\N	ink	tube	2	t	\N	\N	2026-10-08 07:40:35.314541+00
4	skin	Skin	BARRIER FIRST, ALWAYS.	Shop skin	/collections/skin	#d6d4d0	#171214	#e53255	/media/categories/skin.webp	\N	chrome	dropper	3	t	\N	\N	2026-10-08 07:40:35.314542+00
5	bags	Bags	CARRY IT YOUR WAY.	Shop bags	/collections/bags	#6b1f35	#ffffff	#f1b7c4	/media/products/bags/saffron-arc-tote-wine.webp	\N	berry	tote	4	t	\N	\N	2026-10-08 07:40:35.314542+00
6	jewelry	Jewelry	LIGHT, SCULPTED.	Shop jewelry	/collections/jewelry	#eadfce	#171214	#e53255	/media/products/jewelry/solstice-pearl-hoops.webp	\N	champagne	earrings	5	t	\N	\N	2026-10-08 07:40:35.314543+00
\.


--
-- Data for Name: contact_messages; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.contact_messages (id, name, email, subject, message, status, created_at) FROM stdin;
\.


--
-- Data for Name: content_pages; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.content_pages (id, slug, eyebrow, title, intro, body, sections, bg_hex, text_hex, accent_hex, image_url, blurhash, tone, shape, sort, active, starts_at, ends_at, updated_at) FROM stdin;
1	shipping	DELIVERY NOTES	Shipping	Clear timelines, considered packaging, no small print.	\N	[{"title": "Standard delivery", "body": "Complimentary on orders over $60. Orders arrive in 3-5 business days with tracking sent by email."}, {"title": "Express delivery", "body": "$12 flat rate. Place your order before 1 PM local time for delivery in 1-2 business days."}, {"title": "International", "body": "Duties and taxes are calculated at checkout where supported. Delivery typically takes 6-10 business days."}, {"title": "Responsible packaging", "body": "Every order ships in FSC-certified board with paper cushioning. No unnecessary plastic, oversized boxes or filler."}]	#f4efe9	#171214	#e53255	\N	\N	\N	\N	0	t	\N	\N	2026-10-08 07:40:35.317125+00
2	returns	NO HARD FEELINGS	Returns	Changed your mind? We made the return part simple.	\N	[{"title": "30-day window", "body": "Return unopened or gently tested products within 30 days of delivery. Sets must be returned together."}, {"title": "Start a return", "body": "Use your order number and email in the returns portal. A prepaid label and clear packing instructions follow immediately."}, {"title": "Refund timing", "body": "Returns are checked within 3 business days. Your bank may take an additional 3-7 days to post the refund."}, {"title": "Wrong shade?", "body": "Contact our shade team before returning complexion products. We can often solve the mismatch with one quick conversation."}]	#f4efe9	#171214	#e53255	\N	\N	\N	\N	1	t	\N	\N	2026-10-08 07:40:35.317128+00
3	privacy	LAST UPDATED · 07 AUG 2026	Privacy policy	What we collect, why we collect it, and the choices you control.	\N	[{"title": "Information we collect", "body": "We collect details you provide at checkout, when creating an account, joining our list or contacting customer care."}, {"title": "How we use information", "body": "We use it to fulfil orders, provide support, improve the experience and send marketing only where you have opted in."}, {"title": "Cookies and analytics", "body": "Essential cookies keep the store working. Optional analytics and personalisation cookies are controlled through your preferences."}, {"title": "Your rights", "body": "You can request access, correction, deletion or a portable copy of your personal data by contacting privacy@kalicosmetics.com."}]	#f4efe9	#171214	#e53255	\N	\N	\N	\N	2	t	\N	\N	2026-10-08 07:40:35.317129+00
4	terms	THE AGREEMENT	Terms & conditions	The practical rules that govern use of the Kali website and store.	\N	[{"title": "Orders", "body": "An order is accepted when we send dispatch confirmation. We may cancel an order where stock, pricing or payment information is incorrect."}, {"title": "Pricing", "body": "Prices include applicable sales taxes where stated. Promotions cannot be combined unless the offer specifically says otherwise."}, {"title": "Intellectual property", "body": "Kali names, marks, product design, photography and website content may not be copied or commercially reused without permission."}, {"title": "Liability", "body": "Product information is provided in good faith. Always read the packaging and discontinue use if irritation occurs."}]	#f4efe9	#171214	#e53255	\N	\N	\N	\N	3	t	\N	\N	2026-10-08 07:40:35.317129+00
5	accessibility	BEAUTY WITHOUT BARRIERS	Accessibility	We are building an experience more people can use, in more ways.	\N	[{"title": "Our standard", "body": "We aim to conform to WCAG 2.2 Level AA and review new features for keyboard, screen-reader, zoom and contrast support."}, {"title": "What the kit includes", "body": "Visible focus states, semantic headings, labelled controls, reduced-motion support, responsive type and touch-friendly targets."}, {"title": "Need another format?", "body": "Customer care can provide product and policy information in an alternative format. Tell us what works best for you."}, {"title": "Feedback", "body": "If anything blocks your visit, email accessibility@kalicosmetics.com with the page and issue. We respond within two business days."}]	#f4efe9	#171214	#e53255	\N	\N	\N	\N	4	t	\N	\N	2026-10-08 07:40:35.31713+00
6	our-story	KALI, SINCE 2021	Not another beauty standard.	Kali began with a frustration: makeup was still talking about fixing people.	"I wanted Kali to feel like the best conversation in the room: honest, intelligent and impossible to ignore." - AMARA KALI, FOUNDER & CREATIVE DIRECTOR	[{"eyebrow": "01", "title": "Real skin stays visible", "body": "Complexion should move, breathe and still look like you."}, {"eyebrow": "02", "title": "Colour has no rules", "body": "Products are tools for expression, not correction."}, {"eyebrow": "03", "title": "Proof over promises", "body": "We test for wear, comfort and payoff with actual people."}, {"eyebrow": "04", "title": "Less, but considered", "body": "Every launch must add something meaningfully different."}]	#d6aa94	#171214	#e53255	/media/brand/kali-founder-story.png	\N	porcelain	bottle	5	t	\N	\N	2026-10-08 07:40:35.31713+00
7	about	WHO WE ARE	Made for the face you have.	We believe makeup can transform a mood without disguising a person.	We make fewer, better things. Products earn their place through performance, not trend cycles. Shades are considered in every depth and undertone from the first lab sample, not added later.	[{"eyebrow": "01", "title": "Real skin stays visible", "body": "Complexion should move, breathe and still look like you."}, {"eyebrow": "02", "title": "Colour has no rules", "body": "Products are tools for expression, not correction."}, {"eyebrow": "03", "title": "Proof over promises", "body": "We test for wear, comfort and payoff with actual people."}, {"eyebrow": "04", "title": "Less, but considered", "body": "Every launch must add something meaningfully different."}]	#41152f	#ffffff	#e53255	\N	\N	berry	stick	6	t	\N	\N	2026-10-08 07:40:35.317131+00
8	ingredients	FORMULA PHILOSOPHY	What goes in matters.	Performance makeup with skincare intelligence. Every ingredient has a function; every claim has evidence behind it.	What you won't find: animal testing, unnecessary fragrance, glitter microplastics, fear-based marketing.	[{"eyebrow": "01", "title": "CERAMIDES", "body": "Support the skin barrier and help hold onto moisture."}, {"eyebrow": "02", "title": "SQUALANE", "body": "Weightless, skin-compatible softness without greasiness."}, {"eyebrow": "03", "title": "PEPTIDES", "body": "Condition and smooth for a rested, resilient look."}, {"eyebrow": "04", "title": "MINERAL PIGMENTS", "body": "High-impact, true colour selected for a broad shade range."}]	#e8e1d7	#171214	#e53255	/media/pages/ingredients-hero.png	\N	milk	dropper	7	t	\N	\N	2026-10-08 07:40:35.317132+00
9	sustainability	RESPONSIBILITY · REPORT 2026	Less waste. More accountability.	67% less virgin plastic across our core line since 2023.	\N	[{"eyebrow": "82%", "value": "82%", "title": "FSC-certified paper packaging", "body": "Across primary and secondary packs."}, {"eyebrow": "04", "value": "04", "title": "Refillable formats in development", "body": "Complexion and colour, launching through 2027."}, {"eyebrow": "100%", "value": "100%", "title": "Renewable energy at primary production", "body": "Verified annually by our manufacturing partner."}, {"eyebrow": "01", "title": "Remove secondary cartons where they add no protection.", "body": "IN PROGRESS \\u00b7 72%"}, {"eyebrow": "02", "title": "Publish product-level packaging footprints.", "body": "IN PROGRESS \\u00b7 45%"}, {"eyebrow": "03", "title": "Launch a mail-back programme in five markets.", "body": "PILOT \\u00b7 Q2 2027"}]	#bcc4a3	#171214	#e53255	/media/pages/sustainability-hero.png	\N	chrome	jar	8	t	\N	\N	2026-10-08 07:40:35.319379+00
10	lookbook	KALI LOOKS · VOLUME 03	After hours.	Five looks. One colour story. No instructions required.	\N	[{"eyebrow": "LOOK 01", "title": "Soft signal", "body": "Cloud skin \\u00b7 smoked plum \\u00b7 bare lip"}, {"eyebrow": "LOOK 02", "title": "Red line", "body": "Clean skin \\u00b7 optic liner \\u00b7 true red"}, {"eyebrow": "LOOK 03", "title": "Night bloom", "body": "Violet haze \\u00b7 brushed brow \\u00b7 gloss"}]	#171214	#f1b7c4	#e53255	\N	\N	berry	compact	9	t	\N	\N	2026-10-08 07:40:35.319382+00
11	contact	TALK TO A HUMAN	We're here.	Shade question, order issue or just want to say hello? Choose the quickest route.	\N	[{"eyebrow": "Email us", "title": "hello@kalicosmetics.com", "body": "Reply within 1 business day."}, {"eyebrow": "Live chat", "title": "Mon-Fri \\u00b7 9 AM-6 PM", "body": "Start a conversation."}, {"eyebrow": "Visit us", "title": "Find a Kali stockist", "body": "Locations and hours."}]	#f4efe9	#171214	#e53255	/media/pages/contact-care.png	\N	\N	\N	10	t	\N	\N	2026-10-08 07:40:35.320852+00
12	faq	ANSWERS, CLEARLY	Frequently asked.	Can't find what you need? Talk to customer care.	\N	[]	#f4efe9	#171214	#e53255	\N	\N	\N	\N	11	t	\N	\N	2026-10-08 07:40:35.322+00
13	stores	COME SAY HELLO	Find Kali in real life.	Try every texture, meet your shade and take your time. Our artists are here when you want them - not hovering when you don't.	\N	[]	#d6d0c8	#171214	#e53255	\N	\N	\N	\N	12	t	\N	\N	2026-10-08 07:40:35.322004+00
14	journal	NOTES FROM KALI · ISSUE 08	The Kali journal.	Colour, skin, ritual and the people changing beauty culture.	\N	[]	#41152f	#f1b7c4	#e53255	\N	\N	\N	\N	13	t	\N	\N	2026-10-08 07:40:35.322005+00
15	search	FIND YOUR NEXT FAVOURITE	Search Kali	Search by product, category or finish.	\N	[]	#f4efe9	#171214	#e53255	\N	\N	\N	\N	14	t	\N	\N	2026-10-08 07:40:35.322007+00
16	wishlist	SAVED FOR LATER	Your wishlist	Your personal Kali edit. Sign in to keep it synced across devices.	\N	[]	#f4efe9	#171214	#e53255	\N	\N	\N	\N	15	t	\N	\N	2026-10-08 07:40:35.322008+00
17	not-found	WRONG TURN, GOOD TASTE	This page left the party.	The link may be old, or the product has moved.	\N	[]	#e53255	#ffffff	#e53255	\N	\N	\N	\N	16	t	\N	\N	2026-10-08 07:40:35.322008+00
\.


--
-- Data for Name: device_tokens; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.device_tokens (id, token, user_id, platform, active, created_at, last_seen_at) FROM stdin;
1	ExponentPushToken[I_H1ubKvs2nHsuiqa4rrm_]	3	android	t	2026-10-09 03:54:06.506129+00	2026-10-09 07:50:58.662178+00
2	ExponentPushToken[TJUvx5JISCzmDcY-HXR-HQ]	\N	android	t	2026-10-09 11:16:45.525977+00	2026-10-09 11:17:01.648571+00
3	ExponentPushToken[q__cYZDDqyzNvKFCyYG4Wj]	5	android	t	2026-10-09 11:22:46.66159+00	2026-10-09 11:34:09.166533+00
5	ExponentPushToken[g3ACxODdtGdcLtTyuWgys3]	5	android	t	2026-10-09 12:05:03.412794+00	2026-10-09 12:16:31.355828+00
\.


--
-- Data for Name: discount_codes; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.discount_codes (id, code, description, kind, value, min_subtotal_cents, category, starts_at, ends_at, usage_limit, per_customer_limit, used_count, active, created_at, product_ids, owner_email, source_order_id) FROM stdin;
\.


--
-- Data for Name: discount_redemptions; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.discount_redemptions (id, discount_code_id, order_id, email, amount_cents, created_at) FROM stdin;
\.


--
-- Data for Name: faq_entries; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.faq_entries (id, slug, question, answer, topic, sort, active, starts_at, ends_at, updated_at) FROM stdin;
1	vegan-cruelty-free	Are Kali products vegan and cruelty-free?	Yes. Every Kali formula is vegan and neither our finished products nor ingredients are tested on animals.	Product	0	t	\N	\N	2026-10-08 07:40:35.324059+00
2	find-foundation-shade	How do I find my foundation shade?	Use the Shade Finder for an undertone-led match, or contact our shade team with your current foundation and a photo in natural light.	Product	1	t	\N	\N	2026-10-08 07:40:35.324063+00
3	change-cancel-order	Can I change or cancel an order?	Contact us as quickly as possible. Once an order enters packing we cannot guarantee changes, but we will always try.	Orders	2	t	\N	\N	2026-10-08 07:40:35.324063+00
4	sensitive-skin	Are your products suitable for sensitive skin?	We formulate with sensitive skin in mind and clearly disclose fragrance. Patch testing is always recommended for reactive skin.	Product	3	t	\N	\N	2026-10-08 07:40:35.324064+00
5	where-we-ship	Where does Kali ship?	We currently ship across the US, Canada, UK, EU, UAE and Pakistan. Available services appear automatically at checkout.	Shipping	4	t	\N	\N	2026-10-08 07:40:35.324064+00
6	recycle-packaging	How should I recycle the packaging?	Separate mirrors, pumps and mixed-material parts where possible. Each product page includes disposal instructions specific to its pack.	Sustainability	5	t	\N	\N	2026-10-08 07:40:35.324065+00
\.


--
-- Data for Name: gift_card_transactions; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.gift_card_transactions (id, gift_card_id, order_id, amount_cents, note, created_at) FROM stdin;
1	1	\N	5000	Issued	2026-10-09 07:49:44.380938+00
\.


--
-- Data for Name: gift_cards; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.gift_cards (id, code, initial_cents, balance_cents, recipient_email, note, expires_at, active, created_at, format, order_id, purchaser_email, recipient_name, sender_name, message, delivered_at) FROM stdin;
1	GK5DR7EEHDBNBDWV	5000	5000	shoaib0033237@gmail.com	\N	2026-10-22 18:59:59+00	t	2026-10-09 07:49:44.378425+00	admin	\N	\N	\N	\N	\N	\N
\.


--
-- Data for Name: google_browser_sessions; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.google_browser_sessions (id, device_challenge, oauth_verifier, nonce, expires_at, phase, handoff_hash, claims, referral_code, callback_origin) FROM stdin;
\.


--
-- Data for Name: inventory_levels; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.inventory_levels (id, variant_id, branch_id, quantity, updated_at) FROM stdin;
2	2	1	100	2026-10-09 06:34:14.095347+00
3	3	1	100	2026-10-09 06:34:14.095347+00
4	4	1	100	2026-10-09 06:34:14.095347+00
5	5	1	100	2026-10-09 06:34:14.095347+00
6	6	1	100	2026-10-09 06:34:14.095347+00
7	7	1	100	2026-10-09 06:34:14.095347+00
8	8	1	100	2026-10-09 06:34:14.095347+00
9	9	1	100	2026-10-09 06:34:14.095347+00
10	10	1	100	2026-10-09 06:34:14.095347+00
11	11	1	100	2026-10-09 06:34:14.095347+00
12	12	1	100	2026-10-09 06:34:14.095347+00
13	13	1	100	2026-10-09 06:34:14.095347+00
14	14	1	100	2026-10-09 06:34:14.095347+00
15	15	1	100	2026-10-09 06:34:14.095347+00
16	16	1	100	2026-10-09 06:34:14.095347+00
17	17	1	100	2026-10-09 06:34:14.095347+00
18	18	1	100	2026-10-09 06:34:14.095347+00
19	19	1	100	2026-10-09 06:34:14.095347+00
20	20	1	100	2026-10-09 06:34:14.095347+00
21	21	1	100	2026-10-09 06:34:14.095347+00
22	22	1	100	2026-10-09 06:34:14.095347+00
23	23	1	100	2026-10-09 06:34:14.095347+00
24	24	1	100	2026-10-09 06:34:14.095347+00
25	25	1	100	2026-10-09 06:34:14.095347+00
26	26	1	100	2026-10-09 06:34:14.095347+00
27	27	1	100	2026-10-09 06:34:14.095347+00
28	28	1	100	2026-10-09 06:34:14.095347+00
29	29	1	100	2026-10-09 06:34:14.095347+00
30	30	1	100	2026-10-09 06:34:14.095347+00
31	31	1	100	2026-10-09 06:34:14.095347+00
32	32	1	100	2026-10-09 06:34:14.095347+00
33	33	1	100	2026-10-09 06:34:14.095347+00
34	34	1	100	2026-10-09 06:34:14.095347+00
35	35	1	100	2026-10-09 06:34:14.095347+00
36	36	1	100	2026-10-09 06:34:14.095347+00
37	37	1	100	2026-10-09 06:34:14.095347+00
38	38	1	100	2026-10-09 06:34:14.095347+00
39	39	1	100	2026-10-09 06:34:14.095347+00
40	40	1	100	2026-10-09 06:34:14.095347+00
41	41	1	100	2026-10-09 06:34:14.095347+00
42	42	1	100	2026-10-09 06:34:14.095347+00
43	43	1	100	2026-10-09 06:34:14.095347+00
44	44	1	100	2026-10-09 06:34:14.095347+00
45	45	1	100	2026-10-09 06:34:14.095347+00
46	46	1	100	2026-10-09 06:34:14.095347+00
47	47	1	100	2026-10-09 06:34:14.095347+00
48	48	1	100	2026-10-09 06:34:14.095347+00
49	49	1	100	2026-10-09 06:34:14.095347+00
50	50	1	100	2026-10-09 06:34:14.095347+00
51	51	1	100	2026-10-09 06:34:14.095347+00
52	52	1	100	2026-10-09 06:34:14.095347+00
53	53	1	100	2026-10-09 06:34:14.095347+00
54	54	1	100	2026-10-09 06:34:14.095347+00
55	55	1	100	2026-10-09 06:34:14.095347+00
56	56	1	100	2026-10-09 06:34:14.095347+00
57	57	1	100	2026-10-09 06:34:14.095347+00
58	58	1	100	2026-10-09 06:34:14.095347+00
59	59	1	100	2026-10-09 06:34:14.095347+00
60	60	1	100	2026-10-09 06:34:14.095347+00
61	61	1	100	2026-10-09 06:34:14.095347+00
62	62	1	100	2026-10-09 06:34:14.095347+00
63	63	1	100	2026-10-09 06:34:14.095347+00
64	64	1	100	2026-10-09 06:34:14.095347+00
65	65	1	100	2026-10-09 06:34:14.095347+00
66	66	1	100	2026-10-09 06:34:14.095347+00
67	67	1	100	2026-10-09 06:34:14.095347+00
68	68	1	100	2026-10-09 06:34:14.095347+00
69	69	1	100	2026-10-09 06:34:14.095347+00
70	70	1	100	2026-10-09 06:34:14.095347+00
71	71	1	100	2026-10-09 06:34:14.095347+00
72	72	1	100	2026-10-09 06:34:14.095347+00
73	73	1	100	2026-10-09 06:34:14.095347+00
74	74	1	100	2026-10-09 06:34:14.095347+00
75	75	1	100	2026-10-09 06:34:14.095347+00
76	76	1	100	2026-10-09 06:34:14.095347+00
77	77	1	100	2026-10-09 06:34:14.095347+00
78	78	1	100	2026-10-09 06:34:14.095347+00
79	79	1	100	2026-10-09 06:34:14.095347+00
80	80	1	100	2026-10-09 06:34:14.095347+00
81	81	1	100	2026-10-09 06:34:14.095347+00
82	82	1	100	2026-10-09 06:34:14.095347+00
83	83	1	100	2026-10-09 06:34:14.095347+00
84	84	1	100	2026-10-09 06:34:14.095347+00
85	85	1	100	2026-10-09 06:34:14.095347+00
86	86	1	100	2026-10-09 06:34:14.095347+00
87	87	1	100	2026-10-09 06:34:14.095347+00
88	88	1	100	2026-10-09 06:34:14.095347+00
89	89	1	100	2026-10-09 06:34:14.095347+00
90	90	1	100	2026-10-09 06:34:14.095347+00
91	91	1	100	2026-10-09 06:34:14.095347+00
92	92	1	100	2026-10-09 06:34:14.095347+00
93	93	1	100	2026-10-09 06:34:14.095347+00
94	94	1	100	2026-10-09 06:34:14.095347+00
95	95	1	100	2026-10-09 06:34:14.095347+00
96	96	1	100	2026-10-09 06:34:14.095347+00
97	97	1	100	2026-10-09 06:34:14.095347+00
98	98	1	100	2026-10-09 06:34:14.095347+00
99	99	1	100	2026-10-09 06:34:14.095347+00
100	100	1	100	2026-10-09 06:34:14.095347+00
101	101	1	100	2026-10-09 06:34:14.095347+00
102	102	1	100	2026-10-09 06:34:14.095347+00
103	103	1	100	2026-10-09 06:34:14.095347+00
104	104	1	100	2026-10-09 06:34:14.095347+00
105	105	1	100	2026-10-09 06:34:14.095347+00
106	106	1	100	2026-10-09 06:34:14.095347+00
107	107	1	100	2026-10-09 06:34:14.095347+00
108	108	1	100	2026-10-09 06:34:14.095347+00
109	109	1	100	2026-10-09 06:34:14.095347+00
110	110	1	100	2026-10-09 06:34:14.095347+00
111	111	1	100	2026-10-09 06:34:14.095347+00
112	112	1	100	2026-10-09 06:34:14.095347+00
113	113	1	100	2026-10-09 06:34:14.095347+00
114	114	1	100	2026-10-09 06:34:14.095347+00
115	115	1	100	2026-10-09 06:34:14.095347+00
116	116	1	100	2026-10-09 06:34:14.095347+00
117	117	1	100	2026-10-09 06:34:14.095347+00
118	118	1	100	2026-10-09 06:34:14.095347+00
119	119	1	100	2026-10-09 06:34:14.095347+00
120	120	1	100	2026-10-09 06:34:14.095347+00
121	121	1	100	2026-10-09 06:34:14.095347+00
122	122	1	100	2026-10-09 06:34:14.095347+00
123	123	1	100	2026-10-09 06:34:14.095347+00
124	124	1	100	2026-10-09 06:34:14.095347+00
125	125	1	100	2026-10-09 06:34:14.095347+00
126	126	1	100	2026-10-09 06:34:14.095347+00
127	127	1	100	2026-10-09 06:34:14.095347+00
128	128	1	100	2026-10-09 06:34:14.095347+00
129	129	1	100	2026-10-09 06:34:14.095347+00
130	130	1	100	2026-10-09 06:34:14.095347+00
131	131	1	100	2026-10-09 06:34:14.095347+00
132	132	1	100	2026-10-09 06:34:14.095347+00
133	133	1	100	2026-10-09 06:34:14.095347+00
134	134	1	100	2026-10-09 06:34:14.095347+00
135	135	1	100	2026-10-09 06:34:14.095347+00
136	136	1	100	2026-10-09 06:34:14.095347+00
137	137	1	0	2026-10-09 06:34:14.095347+00
138	138	1	100	2026-10-09 06:34:14.095347+00
139	139	1	0	2026-10-09 06:34:14.095347+00
140	1	2	0	2026-10-09 07:11:32.686296+00
141	2	2	0	2026-10-09 07:11:32.686299+00
142	3	2	0	2026-10-09 07:11:32.6863+00
143	4	2	0	2026-10-09 07:11:32.686301+00
144	5	2	0	2026-10-09 07:11:32.686301+00
145	6	2	0	2026-10-09 07:11:32.686302+00
146	7	2	0	2026-10-09 07:11:32.686302+00
147	8	2	0	2026-10-09 07:11:32.686303+00
148	9	2	0	2026-10-09 07:11:32.686303+00
149	10	2	0	2026-10-09 07:11:32.686304+00
150	11	2	0	2026-10-09 07:11:32.686304+00
151	12	2	0	2026-10-09 07:11:32.686305+00
152	13	2	0	2026-10-09 07:11:32.686305+00
153	14	2	0	2026-10-09 07:11:32.686306+00
154	15	2	0	2026-10-09 07:11:32.686306+00
155	16	2	0	2026-10-09 07:11:32.686307+00
156	17	2	0	2026-10-09 07:11:32.686307+00
157	18	2	0	2026-10-09 07:11:32.686308+00
158	19	2	0	2026-10-09 07:11:32.686308+00
159	20	2	0	2026-10-09 07:11:32.686308+00
160	21	2	0	2026-10-09 07:11:32.686309+00
161	22	2	0	2026-10-09 07:11:32.686309+00
162	23	2	0	2026-10-09 07:11:32.68631+00
163	24	2	0	2026-10-09 07:11:32.68631+00
164	25	2	0	2026-10-09 07:11:32.686311+00
165	26	2	0	2026-10-09 07:11:32.686311+00
166	27	2	0	2026-10-09 07:11:32.686312+00
167	28	2	0	2026-10-09 07:11:32.686312+00
168	29	2	0	2026-10-09 07:11:32.686313+00
169	30	2	0	2026-10-09 07:11:32.686313+00
170	31	2	0	2026-10-09 07:11:32.686314+00
171	32	2	0	2026-10-09 07:11:32.686314+00
172	33	2	0	2026-10-09 07:11:32.686315+00
173	34	2	0	2026-10-09 07:11:32.686315+00
174	35	2	0	2026-10-09 07:11:32.686315+00
175	36	2	0	2026-10-09 07:11:32.686316+00
176	37	2	0	2026-10-09 07:11:32.686316+00
177	38	2	0	2026-10-09 07:11:32.686317+00
178	39	2	0	2026-10-09 07:11:32.686317+00
179	40	2	0	2026-10-09 07:11:32.686318+00
180	41	2	0	2026-10-09 07:11:32.686318+00
182	43	2	0	2026-10-09 07:11:32.686319+00
183	44	2	0	2026-10-09 07:11:32.686319+00
184	45	2	0	2026-10-09 07:11:32.68632+00
185	46	2	0	2026-10-09 07:11:32.68632+00
186	47	2	0	2026-10-09 07:11:32.686321+00
187	48	2	0	2026-10-09 07:11:32.686321+00
188	49	2	0	2026-10-09 07:11:32.686322+00
189	50	2	0	2026-10-09 07:11:32.686322+00
190	51	2	0	2026-10-09 07:11:32.686323+00
191	52	2	0	2026-10-09 07:11:32.686323+00
192	53	2	0	2026-10-09 07:11:32.686324+00
193	54	2	0	2026-10-09 07:11:32.686324+00
194	55	2	0	2026-10-09 07:11:32.686324+00
195	56	2	0	2026-10-09 07:11:32.686325+00
196	57	2	0	2026-10-09 07:11:32.686325+00
197	58	2	0	2026-10-09 07:11:32.686326+00
198	59	2	0	2026-10-09 07:11:32.686326+00
199	60	2	0	2026-10-09 07:11:32.686327+00
200	61	2	0	2026-10-09 07:11:32.686327+00
201	62	2	0	2026-10-09 07:11:32.686327+00
202	63	2	0	2026-10-09 07:11:32.686328+00
203	64	2	0	2026-10-09 07:11:32.686328+00
204	65	2	0	2026-10-09 07:11:32.686329+00
205	66	2	0	2026-10-09 07:11:32.686329+00
206	67	2	0	2026-10-09 07:11:32.68633+00
207	68	2	0	2026-10-09 07:11:32.68633+00
208	69	2	0	2026-10-09 07:11:32.686331+00
209	70	2	0	2026-10-09 07:11:32.686331+00
210	71	2	0	2026-10-09 07:11:32.686332+00
211	72	2	0	2026-10-09 07:11:32.686332+00
212	73	2	0	2026-10-09 07:11:32.686333+00
213	74	2	0	2026-10-09 07:11:32.686333+00
214	75	2	0	2026-10-09 07:11:32.686334+00
215	76	2	0	2026-10-09 07:11:32.686334+00
216	77	2	0	2026-10-09 07:11:32.686335+00
217	78	2	0	2026-10-09 07:11:32.686335+00
218	79	2	0	2026-10-09 07:11:32.686335+00
219	80	2	0	2026-10-09 07:11:32.686336+00
220	81	2	0	2026-10-09 07:11:32.686336+00
221	82	2	0	2026-10-09 07:11:32.686337+00
222	83	2	0	2026-10-09 07:11:32.686337+00
223	84	2	0	2026-10-09 07:11:32.686338+00
224	85	2	0	2026-10-09 07:11:32.686338+00
225	86	2	0	2026-10-09 07:11:32.686339+00
226	87	2	0	2026-10-09 07:11:32.686339+00
227	88	2	0	2026-10-09 07:11:32.686339+00
228	89	2	0	2026-10-09 07:11:32.68634+00
229	90	2	0	2026-10-09 07:11:32.68634+00
230	91	2	0	2026-10-09 07:11:32.686341+00
231	92	2	0	2026-10-09 07:11:32.686341+00
232	93	2	0	2026-10-09 07:11:32.686342+00
233	94	2	0	2026-10-09 07:11:32.686342+00
234	95	2	0	2026-10-09 07:11:32.686342+00
235	96	2	0	2026-10-09 07:11:32.686343+00
236	97	2	0	2026-10-09 07:11:32.686343+00
237	98	2	0	2026-10-09 07:11:32.686344+00
238	99	2	0	2026-10-09 07:11:32.686344+00
239	100	2	0	2026-10-09 07:11:32.686345+00
240	101	2	0	2026-10-09 07:11:32.686345+00
241	102	2	0	2026-10-09 07:11:32.686345+00
242	103	2	0	2026-10-09 07:11:32.686346+00
243	104	2	0	2026-10-09 07:11:32.686346+00
244	105	2	0	2026-10-09 07:11:32.686347+00
245	106	2	0	2026-10-09 07:11:32.686347+00
246	107	2	0	2026-10-09 07:11:32.686347+00
247	108	2	0	2026-10-09 07:11:32.686348+00
248	109	2	0	2026-10-09 07:11:32.686348+00
249	110	2	0	2026-10-09 07:11:32.686349+00
250	111	2	0	2026-10-09 07:11:32.686349+00
251	112	2	0	2026-10-09 07:11:32.68635+00
252	113	2	0	2026-10-09 07:11:32.68635+00
253	114	2	0	2026-10-09 07:11:32.68635+00
254	115	2	0	2026-10-09 07:11:32.686351+00
255	116	2	0	2026-10-09 07:11:32.686351+00
256	117	2	0	2026-10-09 07:11:32.686352+00
257	118	2	0	2026-10-09 07:11:32.686352+00
258	119	2	0	2026-10-09 07:11:32.686353+00
259	120	2	0	2026-10-09 07:11:32.686354+00
260	121	2	0	2026-10-09 07:11:32.686354+00
261	122	2	0	2026-10-09 07:11:32.686354+00
262	123	2	0	2026-10-09 07:11:32.686355+00
263	124	2	0	2026-10-09 07:11:32.686355+00
264	125	2	0	2026-10-09 07:11:32.686356+00
265	126	2	0	2026-10-09 07:11:32.686356+00
266	127	2	0	2026-10-09 07:11:32.686356+00
267	128	2	0	2026-10-09 07:11:32.686357+00
268	129	2	0	2026-10-09 07:11:32.686357+00
269	130	2	0	2026-10-09 07:11:32.686358+00
270	131	2	0	2026-10-09 07:11:32.686358+00
271	132	2	0	2026-10-09 07:11:32.686359+00
272	133	2	0	2026-10-09 07:11:32.686359+00
273	134	2	0	2026-10-09 07:11:32.68636+00
274	135	2	0	2026-10-09 07:11:32.68636+00
275	136	2	0	2026-10-09 07:11:32.68636+00
276	137	2	0	2026-10-09 07:11:32.686361+00
277	138	2	0	2026-10-09 07:11:32.686361+00
278	139	2	0	2026-10-09 07:11:32.686362+00
181	42	2	20	2026-10-09 07:12:07.734315+00
1	1	1	98	2026-10-09 12:07:47.750074+00
\.


--
-- Data for Name: inventory_movements; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.inventory_movements (id, variant_id, branch_id, actor_id, delta, quantity_after, reason, reference, note, created_at) FROM stdin;
1	1	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
2	2	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
3	3	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
4	4	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
5	5	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
6	6	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
7	7	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
8	8	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
9	9	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
10	10	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
11	11	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
12	12	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
13	13	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
14	14	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
15	15	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
16	16	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
17	17	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
18	18	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
19	19	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
20	20	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
21	21	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
22	22	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
23	23	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
24	24	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
25	25	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
26	26	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
27	27	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
28	28	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
29	29	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
30	30	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
31	31	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
32	32	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
33	33	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
34	34	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
35	35	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
36	36	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
37	37	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
38	38	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
39	39	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
40	40	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
41	41	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
42	42	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
43	43	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
44	44	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
45	45	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
46	46	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
47	47	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
48	48	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
49	49	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
50	50	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
51	51	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
52	52	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
53	53	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
54	54	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
55	55	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
56	56	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
57	57	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
58	58	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
59	59	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
60	60	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
61	61	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
62	62	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
63	63	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
64	64	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
65	65	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
66	66	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
67	67	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
68	68	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
69	69	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
70	70	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
71	71	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
72	72	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
73	73	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
74	74	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
75	75	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
76	76	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
77	77	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
78	78	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
79	79	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
80	80	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
81	81	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
82	82	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
83	83	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
84	84	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
85	85	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
86	86	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
87	87	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
88	88	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
89	89	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
90	90	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
91	91	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
92	92	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
93	93	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
94	94	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
95	95	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
96	96	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
97	97	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
98	98	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
99	99	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
100	100	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
101	101	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
102	102	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
103	103	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
104	104	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
105	105	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
106	106	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
107	107	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
108	108	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
109	109	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
110	110	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
111	111	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
112	112	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
113	113	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
114	114	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
115	115	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
116	116	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
117	117	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
118	118	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
119	119	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
120	120	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
121	121	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
122	122	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
123	123	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
124	124	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
125	125	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
126	126	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
127	127	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
128	128	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
129	129	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
130	130	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
131	131	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
132	132	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
133	133	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
134	134	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
135	135	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
136	136	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
137	138	1	\N	100	100	opening	\N	Existing catalog stock	2026-10-09 06:34:14.095347+00
138	42	2	4	20	20	recount	\N		2026-10-09 07:12:07.735411+00
139	1	1	5	-1	99	pos_sale	POS-6D70A22B33EF	\N	2026-10-09 11:24:27.72579+00
140	1	1	5	-1	98	pos_sale	POS-DDC1985B8982	\N	2026-10-09 12:07:47.751173+00
\.


--
-- Data for Name: journal_articles; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.journal_articles (id, slug, tag, title, excerpt, body, author, read_minutes, published_at, is_feature, bg_hex, text_hex, accent_hex, image_url, blurhash, tone, shape, sort, active, starts_at, ends_at, updated_at) FROM stdin;
1	skin-first-makeup	THE KALI METHOD	Why makeup looks better when skin comes first	Great makeup does not begin with coverage. It begins with attention.	Great makeup does not begin with coverage. It begins with attention: to texture, to comfort, to the life your face is about to live.\n\nFor years, the first instruction in beauty was to correct. Cover the redness. Blur the texture. Hide the tiredness. The result could be polished, but it often felt like starting the day by arguing with your own face.\n\n## Preparation is not correction\n\nA skin-first approach asks a different question: what would make this face feel good right now? Sometimes the answer is hydration. Sometimes it is less product. Sometimes it is a bright, uncompromising red lip and nothing else.\n\n> When skin still looks like skin, colour feels more alive.\n\nThe method is deliberately simple. Work in thin layers, use warmth from your fingers, and pause between steps. Let skincare settle before complexion. Place coverage only where it changes the overall impression.\n\n## Leave evidence of a person\n\nFreckles, lines and the natural shifts in tone across a face are not technical problems. They are the details that keep a look dynamic, dimensional and specific to its wearer.	Maya Sen	6	2026-08-04 00:00:00+00	f	#f1b7c4	#171214	#e53255	/media/journal/skin-first-makeup.png	\N	\N	\N	0	t	\N	\N	2026-10-08 07:40:35.3262+00
2	red-lip-theory	COLOUR THEORY	The red lip is not one colour. Find yours.	Blue-red, brick, oxblood, coral-red: the same instruction reads differently on every face.	A red lip is a category, not a shade. Undertone decides whether a red reads sharp, warm or nocturnal on you.\n\n## Start with contrast, not colour\n\nDecide how much contrast you want against your skin first. Then pick the temperature. Then pick the finish. In that order, the choice gets easy.	Maya Sen	5	2026-07-22 00:00:00+00	f	#e53255	#ffffff	#f1b7c4	/media/journal/red-lip-theory.png	\N	\N	\N	1	t	\N	\N	2026-10-08 07:40:35.326204+00
3	night-routine	RITUALS	The seven-minute night routine we actually keep	Short enough to do tired. Complete enough to matter.	Consistency beats complexity. Seven minutes, four steps, no negotiation.\n\n## Cleanse, then wait\n\nMoon Milk on dry skin, warm water, no scrubbing. Wait a minute before the next step - damp skin absorbs better than wet skin.	Maya Sen	4	2026-07-09 00:00:00+00	f	#171214	#f1b7c4	#e53255	/media/journal/night-routine.png	\N	\N	\N	2	t	\N	\N	2026-10-08 07:40:35.326205+00
4	getting-ready-is-the-event	COVER STORY	Getting ready is not the before. It is the event.	Five artists on the private ritual, public performance and pure pleasure of putting on a face.	The mirror is a stage before it is a tool.\n\n## The private half hour\n\nEvery artist we spoke to described the same thing: the part of the night they would not give up is the part nobody sees.	Maya Sen	8	2026-08-06 00:00:00+00	t	#41152f	#ffffff	#f1b7c4	/media/journal/getting-ready.png	\N	\N	\N	3	t	\N	\N	2026-10-08 07:40:35.327913+00
\.


--
-- Data for Name: media_assets; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.media_assets (id, url, filename, content_type, size_bytes, width, height, blurhash, alt, uploaded_by, created_at) FROM stdin;
1	/media/2026/10/096e9c8b2e02d4da91e4213282d9a65c.png	kali-look-2026-09-28.png	image/png	1664171	1344	768	\N	50% off	4	2026-10-09 07:50:33.660629+00
\.


--
-- Data for Name: memberships; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.memberships (id, user_id, status, starts_at, ends_at, order_id, price_cents, source, note, created_at) FROM stdin;
\.


--
-- Data for Name: newsletter_subscribers; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.newsletter_subscribers (id, email, active, created_at) FROM stdin;
\.


--
-- Data for Name: notification_reads; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.notification_reads (id, user_id, notification_id) FROM stdin;
1	3	3
\.


--
-- Data for Name: offers; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.offers (id, announced_at, slug, badge, title, description, discount_type, discount_value, code, terms, target_route, bg_hex, text_hex, accent_hex, image_url, blurhash, tone, shape, sort, active, starts_at, ends_at, updated_at) FROM stdin;
1	2026-10-08 07:40:35.295124+00	free-shipping-60	SHIPPING	Complimentary shipping over $60	Orders arrive in 3-5 business days with tracking sent by email.	shipping	0	\N	\N	/shop	#f4efe9	#171214	#e53255	\N	\N	milk	bottle	0	t	\N	\N	2026-10-08 07:40:35.329495+00
2	2026-10-08 07:40:35.295214+00	after-dark-collection	NEW	The After Dark collection	Colour after hours. Five limited shades.	none	0	\N	\N	/collections/new	#41152f	#ffffff	#f1b7c4	\N	\N	berry	stick	1	t	\N	\N	2026-10-08 07:40:35.329499+00
3	2026-10-08 07:40:35.295244+00	shade-match-guarantee	GUARANTEE	Wrong shade? Talk to us first.	Contact our shade team before returning complexion products. We can often solve the mismatch in one conversation.	none	0	\N	\N	/shade-finder	#e53255	#ffffff	#f1b7c4	\N	\N	porcelain	bottle	2	t	\N	\N	2026-10-08 07:40:35.3295+00
\.


--
-- Data for Name: order_items; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.order_items (id, order_id, product_id, variant_id, sku, product_name, shade, quantity, unit_price_cents, meta) FROM stdin;
\.


--
-- Data for Name: orders; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.orders (id, number, user_id, email, status, shipping_address, payment_method, payment_status, payment_intent_id, shipping_provider_id, tracking_code, tracking_url, label_url, subtotal_cents, shipping_cents, tax_cents, total_cents, discount_cents, discount_code, gift_card_cents, gift_card_id, points_redeemed, points_discount_cents, extras_cents, member_discount_cents, phone, whatsapp_opt_in, created_at) FROM stdin;
\.


--
-- Data for Name: password_resets; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.password_resets (id, user_id, token_hash, expires_at, used_at) FROM stdin;
\.


--
-- Data for Name: points_transactions; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.points_transactions (id, user_id, delta, status, reason, note, order_id, created_at) FROM stdin;
1	2	25	available	action:signup	Create an account	\N	2026-10-08 11:12:48.486281+00
2	3	25	available	action:signup	Create an account	\N	2026-10-08 14:05:28.317585+00
3	5	25	available	action:signup	Create an account	\N	2026-10-09 09:02:59.86922+00
\.


--
-- Data for Name: pos_sale_items; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.pos_sale_items (id, sale_id, product_id, variant_id, product_name, variant_name, sku, barcode, quantity, unit_price_cents, line_total_cents) FROM stdin;
1	1	1	1	Electric Petal Lip Oil	Petal Mist	ELECTRIC-PETAL-LIP-OIL-01	KALI0000000001	1	3000	3000
2	2	1	1	Electric Petal Lip Oil	Petal Mist	ELECTRIC-PETAL-LIP-OIL-01	KALI0000000001	1	3000	3000
\.


--
-- Data for Name: pos_sales; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.pos_sales (id, number, request_key, branch_id, cashier_id, payment_method, subtotal_cents, total_cents, tendered_cents, change_cents, created_at, request_fingerprint, branch_name, branch_address, payment_reference, payment_confirmed_at) FROM stdin;
1	POS-6D70A22B33EF	de1c0901e15943ec8e88c39de51252f1	1	5	cash	3000	3000	3000	0	2026-10-09 11:24:27.715341+00	b900f1487af6689ed41d0fab260254f8cc2175e4180765cdb6dc25c71be71b56	Khanpur	Model Town Khanpur	\N	\N
2	POS-DDC1985B8982	8aebfe6d417b4c93b329bd330d47bc1e	1	5	card_terminal	3000	3000	3000	0	2026-10-09 12:07:47.74334+00	ebecf0e1885c5b6ca85792ff22077c8641d75cccf03230bcf06becd6eb27971f	Khanpur	Model Town Khanpur	\N	2026-10-09 12:07:47.735277+00
\.


--
-- Data for Name: pos_scanner_events; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.pos_scanner_events (id, session_id, event_key, scanner_id, item, created_at) FROM stdin;
1	-Cqt_tqdW3WrajtSTh1w6m_GqlctQUcC	production-smoke-scanner-20261009	1	{"code": "KALI0000000042", "item": {"variant_id": 42, "product_id": 12, "product_name": "After Dark Lip Colour", "variant_name": "Rebel Rose", "sku": "AFTER-DARK-LIP-COLOUR-01", "barcode": "KALI0000000042", "price": 28.0, "image_url": "/media/products/shades/after-dark-lip-colour-rebel-rose.webp", "branch_stock": 100}}	1791545971
2	Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce	c14d392e9e734f7182d0ea6d2739c3e5	5	{"code": "KALI0000000001", "item": {"variant_id": 1, "product_id": 1, "product_name": "Electric Petal Lip Oil", "variant_name": "Petal Mist", "sku": "ELECTRIC-PETAL-LIP-OIL-01", "barcode": "KALI0000000001", "price": 30.0, "image_url": "/media/products/shades/electric-petal-lip-oil-petal-mist.webp", "branch_stock": 99}}	1791547607
3	Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce	22810ca68ca74c5294aa3c6443a1dde2	5	{"code": "KALI0000000001", "item": {"variant_id": 1, "product_id": 1, "product_name": "Electric Petal Lip Oil", "variant_name": "Petal Mist", "sku": "ELECTRIC-PETAL-LIP-OIL-01", "barcode": "KALI0000000001", "price": 30.0, "image_url": "/media/products/shades/electric-petal-lip-oil-petal-mist.webp", "branch_stock": 99}}	1791547610
4	Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce	99390f39128e48e18bcf6537629055d2	5	{"code": "KALI0000000001", "item": {"variant_id": 1, "product_id": 1, "product_name": "Electric Petal Lip Oil", "variant_name": "Petal Mist", "sku": "ELECTRIC-PETAL-LIP-OIL-01", "barcode": "KALI0000000001", "price": 30.0, "image_url": "/media/products/shades/electric-petal-lip-oil-petal-mist.webp", "branch_stock": 99}}	1791547629
\.


--
-- Data for Name: pos_scanner_sessions; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.pos_scanner_sessions (id, code_hash, branch_id, owner_id, scanner_id, created_at, pair_expires_at, expires_at, last_web_seen, closed_at) FROM stdin;
-Cqt_tqdW3WrajtSTh1w6m_GqlctQUcC	9f1f092768a856850a8b8ce4da2f17d379f0339591f7c479b11ad2d4b1a370d8	1	1	1	1791545971	1791546271	1791589171	1791545971	1791545971
Ny9DU7QtiNTeskKFmMuIY4hUyYapoIce	f248135c24f260d55e15f5c004190e782d86751d9727464d5a8d1d3b25bd5b16	1	5	5	1791547542	1791547842	1791590742	1791547647	1791547656
\.


--
-- Data for Name: product_images; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.product_images (id, product_id, url, alt, blurhash, sort) FROM stdin;
\.


--
-- Data for Name: product_variants; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.product_variants (id, product_id, sku, name, shade_hex, stock, price_cents, image_url, sort, active, barcode) FROM stdin;
1	1	ELECTRIC-PETAL-LIP-OIL-01	Petal Mist	#f3b4bf	98	\N	/media/products/shades/electric-petal-lip-oil-petal-mist.webp	0	t	KALI0000000001
2	1	ELECTRIC-PETAL-LIP-OIL-02	Rose Current	#df718c	100	\N	/media/products/shades/electric-petal-lip-oil-rose-current.webp	1	t	KALI0000000002
3	1	ELECTRIC-PETAL-LIP-OIL-03	Berry Volt	#bc3e68	100	\N	/media/products/shades/electric-petal-lip-oil-berry-volt.webp	2	t	KALI0000000003
4	1	ELECTRIC-PETAL-LIP-OIL-04	Plum Circuit	#812747	100	\N	/media/products/shades/electric-petal-lip-oil-plum-circuit.webp	3	t	KALI0000000004
5	2	RITUAL-ROUGE-LIPSTICK-01	Scarlet Rite	#df3e55	100	\N	/media/products/shades/ritual-rouge-lipstick-scarlet-rite.webp	0	t	KALI0000000005
6	2	RITUAL-ROUGE-LIPSTICK-02	Signal Red	#be2449	100	\N	/media/products/shades/ritual-rouge-lipstick-signal-red.webp	1	t	KALI0000000006
7	2	RITUAL-ROUGE-LIPSTICK-03	Night Rouge	#8e193d	100	\N	/media/products/shades/ritual-rouge-lipstick-night-rouge.webp	2	t	KALI0000000007
8	2	RITUAL-ROUGE-LIPSTICK-04	Burnt Rose	#a94c58	100	\N	/media/products/shades/ritual-rouge-lipstick-burnt-rose.webp	3	t	KALI0000000008
9	2	RITUAL-ROUGE-LIPSTICK-05	Black Cherry	#5a1730	100	\N	/media/products/shades/ritual-rouge-lipstick-black-cherry.webp	4	t	KALI0000000009
10	3	MIRROR-SKIN-CONCEALER-01	Fair 01	#f1d0b3	100	\N	/media/products/shades/mirror-skin-concealer-fair-01.webp	0	t	KALI0000000010
11	3	MIRROR-SKIN-CONCEALER-02	Light 03	#deb08b	100	\N	/media/products/shades/mirror-skin-concealer-light-03.webp	1	t	KALI0000000011
12	3	MIRROR-SKIN-CONCEALER-03	Medium 07	#c88960	100	\N	/media/products/shades/mirror-skin-concealer-medium-07.webp	2	t	KALI0000000012
13	3	MIRROR-SKIN-CONCEALER-04	Tan 10	#9f613f	100	\N	/media/products/shades/mirror-skin-concealer-tan-10.webp	3	t	KALI0000000013
14	3	MIRROR-SKIN-CONCEALER-05	Deep 14	#70422f	100	\N	/media/products/shades/mirror-skin-concealer-deep-14.webp	4	t	KALI0000000014
15	3	MIRROR-SKIN-CONCEALER-06	Rich 17	#45291f	100	\N	/media/products/shades/mirror-skin-concealer-rich-17.webp	5	t	KALI0000000015
16	4	AFTERGLOW-CREAM-BLUSH-01	First Light	#ed9d98	100	\N	/media/products/shades/afterglow-cream-blush-first-light.webp	0	t	KALI0000000016
17	4	AFTERGLOW-CREAM-BLUSH-02	Heatwave	#df6c79	100	\N	/media/products/shades/afterglow-cream-blush-heatwave.webp	1	t	KALI0000000017
18	4	AFTERGLOW-CREAM-BLUSH-03	Wild Rose	#c74765	100	\N	/media/products/shades/afterglow-cream-blush-wild-rose.webp	2	t	KALI0000000018
19	4	AFTERGLOW-CREAM-BLUSH-04	Night Flush	#95404f	100	\N	/media/products/shades/afterglow-cream-blush-night-flush.webp	3	t	KALI0000000019
20	5	HALO-MELT-HIGHLIGHTER-01	Moon Pearl	#f4dfcc	100	\N	/media/products/shades/halo-melt-highlighter-moon-pearl.webp	0	t	KALI0000000020
21	5	HALO-MELT-HIGHLIGHTER-02	Champagne Beam	#e7c096	100	\N	/media/products/shades/halo-melt-highlighter-champagne-beam.webp	1	t	KALI0000000021
22	5	HALO-MELT-HIGHLIGHTER-03	Rose Gold	#d69a78	100	\N	/media/products/shades/halo-melt-highlighter-rose-gold.webp	2	t	KALI0000000022
23	5	HALO-MELT-HIGHLIGHTER-04	Bronze Halo	#a96f55	100	\N	/media/products/shades/halo-melt-highlighter-bronze-halo.webp	3	t	KALI0000000023
24	6	NIGHT-GARDEN-EYE-PALETTE-01	Moonpetal	#ead4cf	100	\N	/media/products/shades/night-garden-eye-palette-moonpetal.webp	0	t	KALI0000000024
25	6	NIGHT-GARDEN-EYE-PALETTE-02	Dusty Rose	#c99896	100	\N	/media/products/shades/night-garden-eye-palette-dusty-rose.webp	1	t	KALI0000000025
26	6	NIGHT-GARDEN-EYE-PALETTE-03	Mulberry	#9d5e70	100	\N	/media/products/shades/night-garden-eye-palette-mulberry.webp	2	t	KALI0000000026
27	6	NIGHT-GARDEN-EYE-PALETTE-04	Mushroom	#d2b4ac	100	\N	/media/products/shades/night-garden-eye-palette-mushroom.webp	3	t	KALI0000000027
28	6	NIGHT-GARDEN-EYE-PALETTE-05	Orchid	#a65a73	100	\N	/media/products/shades/night-garden-eye-palette-orchid.webp	4	t	KALI0000000028
29	6	NIGHT-GARDEN-EYE-PALETTE-06	Bramble	#713650	100	\N	/media/products/shades/night-garden-eye-palette-bramble.webp	5	t	KALI0000000029
30	6	NIGHT-GARDEN-EYE-PALETTE-07	Petal Taupe	#cba79a	100	\N	/media/products/shades/night-garden-eye-palette-petal-taupe.webp	6	t	KALI0000000030
31	6	NIGHT-GARDEN-EYE-PALETTE-08	Bark	#7a5958	100	\N	/media/products/shades/night-garden-eye-palette-bark.webp	7	t	KALI0000000031
32	6	NIGHT-GARDEN-EYE-PALETTE-09	Midnight	#3d3038	100	\N	/media/products/shades/night-garden-eye-palette-midnight.webp	8	t	KALI0000000032
33	7	INK-BLOOM-MASCARA-STD	Default	\N	100	\N	/media/products/ink-bloom-mascara.webp	0	t	KALI0000000033
34	8	DEW-CODE-ESSENCE-STD	Default	\N	100	\N	/media/products/dew-code-essence.webp	0	t	KALI0000000034
35	9	BARRIER-BLOOM-CREAM-STD	Default	\N	100	\N	/media/products/barrier-bloom-cream.webp	0	t	KALI0000000035
36	10	DAYBREAK-SPF-SERUM-STD	Default	\N	100	\N	/media/products/daybreak-spf-serum.webp	0	t	KALI0000000036
37	11	VELVET-VEIL-FOUNDATION-01	Porcelain 01	#f3c9a9	100	\N	/media/products/shades/velvet-veil-foundation-porcelain-01.webp	0	t	KALI0000000037
38	11	VELVET-VEIL-FOUNDATION-02	Light-Medium 05	#d99d74	100	\N	/media/products/shades/velvet-veil-foundation-light-medium-05.webp	1	t	KALI0000000038
39	11	VELVET-VEIL-FOUNDATION-03	Medium 07	#b9744e	100	\N	/media/products/shades/velvet-veil-foundation-medium-07.webp	2	t	KALI0000000039
40	11	VELVET-VEIL-FOUNDATION-04	Deep 12	#7d452f	100	\N	/media/products/shades/velvet-veil-foundation-deep-12.webp	3	t	KALI0000000040
41	11	VELVET-VEIL-FOUNDATION-05	Deep 16	#49291f	100	\N	/media/products/shades/velvet-veil-foundation-deep-16.webp	4	t	KALI0000000041
42	12	AFTER-DARK-LIP-COLOUR-01	Rebel Rose	#8f183d	100	\N	/media/products/shades/after-dark-lip-colour-rebel-rose.webp	0	t	KALI0000000042
43	12	AFTER-DARK-LIP-COLOUR-02	Lacquer	#b12d50	100	\N	/media/products/shades/after-dark-lip-colour-lacquer.webp	1	t	KALI0000000043
44	12	AFTER-DARK-LIP-COLOUR-03	Night Bloom	#6d102f	100	\N	/media/products/shades/after-dark-lip-colour-night-bloom.webp	2	t	KALI0000000044
45	12	AFTER-DARK-LIP-COLOUR-04	Soft Clay	#c45a61	100	\N	/media/products/shades/after-dark-lip-colour-soft-clay.webp	3	t	KALI0000000045
46	12	AFTER-DARK-LIP-COLOUR-05	Oxblood	#4c1c2a	100	\N	/media/products/shades/after-dark-lip-colour-oxblood.webp	4	t	KALI0000000046
47	13	NOIR-LASH-MASCARA-STD	Default	\N	100	\N	/media/products/noir-lash-mascara.webp	0	t	KALI0000000047
48	14	GLASS-SKIN-SERUM-STD	Default	\N	100	\N	/media/products/glass-skin-serum.webp	0	t	KALI0000000048
49	15	FLUSH-CODE-BLUSH-01	Flushed	#df6c79	100	\N	/media/products/shades/flush-code-blush-flushed.webp	0	t	KALI0000000049
50	15	FLUSH-CODE-BLUSH-02	Signal	#c74765	100	\N	/media/products/shades/flush-code-blush-signal.webp	1	t	KALI0000000050
51	15	FLUSH-CODE-BLUSH-03	Sunlit	#d58c78	100	\N	/media/products/shades/flush-code-blush-sunlit.webp	2	t	KALI0000000051
52	15	FLUSH-CODE-BLUSH-04	Dusk	#a84951	100	\N	/media/products/shades/flush-code-blush-dusk.webp	3	t	KALI0000000052
53	16	MOON-MILK-CLEANSER-STD	Default	\N	100	\N	/media/products/moon-milk-cleanser.webp	0	t	KALI0000000053
54	17	OPTIC-INK-LINER-STD	Default	\N	100	\N	/media/products/optic-ink-liner.webp	0	t	KALI0000000054
55	18	CLOUD-KISS-BALM-01	Powder	#e7a6b5	100	\N	/media/products/shades/cloud-kiss-balm-powder.webp	0	t	KALI0000000055
56	18	CLOUD-KISS-BALM-02	Rosewood	#ba657d	100	\N	/media/products/shades/cloud-kiss-balm-rosewood.webp	1	t	KALI0000000056
57	18	CLOUD-KISS-BALM-03	Plum Kiss	#884256	100	\N	/media/products/shades/cloud-kiss-balm-plum-kiss.webp	2	t	KALI0000000057
58	19	BARE-LIGHT-SKIN-TINT-01	Ivory 02	#f2cfb2	100	\N	/media/products/shades/bare-light-skin-tint-ivory-02.webp	0	t	KALI0000000058
59	19	BARE-LIGHT-SKIN-TINT-02	Sand 06	#dda981	100	\N	/media/products/shades/bare-light-skin-tint-sand-06.webp	1	t	KALI0000000059
60	19	BARE-LIGHT-SKIN-TINT-03	Honey 09	#bd8059	100	\N	/media/products/shades/bare-light-skin-tint-honey-09.webp	2	t	KALI0000000060
61	19	BARE-LIGHT-SKIN-TINT-04	Amber 13	#8e573c	100	\N	/media/products/shades/bare-light-skin-tint-amber-13.webp	3	t	KALI0000000061
62	19	BARE-LIGHT-SKIN-TINT-05	Espresso 17	#5d3528	100	\N	/media/products/shades/bare-light-skin-tint-espresso-17.webp	4	t	KALI0000000062
63	20	SOFT-FOCUS-SCULPT-STICK-01	Soft Tan	#c89470	100	\N	/media/products/shades/soft-focus-sculpt-stick-soft-tan.webp	0	t	KALI0000000063
64	20	SOFT-FOCUS-SCULPT-STICK-02	Warm Bronze	#9c6749	100	\N	/media/products/shades/soft-focus-sculpt-stick-warm-bronze.webp	1	t	KALI0000000064
65	20	SOFT-FOCUS-SCULPT-STICK-03	Deep Umber	#72452f	100	\N	/media/products/shades/soft-focus-sculpt-stick-deep-umber.webp	2	t	KALI0000000065
66	20	SOFT-FOCUS-SCULPT-STICK-04	Rich Cocoa	#4e3025	100	\N	/media/products/shades/soft-focus-sculpt-stick-rich-cocoa.webp	3	t	KALI0000000066
67	21	HALO-LIGHT-POWDER-01	Pearl	#f0d8bd	100	\N	/media/products/shades/halo-light-powder-pearl.webp	0	t	KALI0000000067
68	21	HALO-LIGHT-POWDER-02	Champagne	#dfbd94	100	\N	/media/products/shades/halo-light-powder-champagne.webp	1	t	KALI0000000068
69	21	HALO-LIGHT-POWDER-03	Golden	#bf8d62	100	\N	/media/products/shades/halo-light-powder-golden.webp	2	t	KALI0000000069
70	21	HALO-LIGHT-POWDER-04	Bronze	#8b5c40	100	\N	/media/products/shades/halo-light-powder-bronze.webp	3	t	KALI0000000070
71	22	VINYL-DREAM-GLOSS-01	Pink Glass	#d47b8d	100	\N	/media/products/shades/vinyl-dream-gloss-pink-glass.webp	0	t	KALI0000000071
72	22	VINYL-DREAM-GLOSS-02	Cherry Vinyl	#a52d50	100	\N	/media/products/shades/vinyl-dream-gloss-cherry-vinyl.webp	1	t	KALI0000000072
73	22	VINYL-DREAM-GLOSS-03	Blackberry	#7a193a	100	\N	/media/products/shades/vinyl-dream-gloss-blackberry.webp	2	t	KALI0000000073
74	22	VINYL-DREAM-GLOSS-04	Night Fig	#522034	100	\N	/media/products/shades/vinyl-dream-gloss-night-fig.webp	3	t	KALI0000000074
75	23	LINE-AND-DEFINE-PENCIL-01	Nude Rose	#b46d68	100	\N	/media/products/shades/line-and-define-pencil-nude-rose.webp	0	t	KALI0000000075
76	23	LINE-AND-DEFINE-PENCIL-02	Spice	#934950	100	\N	/media/products/shades/line-and-define-pencil-spice.webp	1	t	KALI0000000076
77	23	LINE-AND-DEFINE-PENCIL-03	Oxblood	#6f2f3d	100	\N	/media/products/shades/line-and-define-pencil-oxblood.webp	2	t	KALI0000000077
78	23	LINE-AND-DEFINE-PENCIL-04	Espresso	#4b2630	100	\N	/media/products/shades/line-and-define-pencil-espresso.webp	3	t	KALI0000000078
79	24	DREAM-STATE-LIP-MASK-01	Bare	#dca0ae	100	\N	/media/products/shades/dream-state-lip-mask-bare.webp	0	t	KALI0000000079
80	24	DREAM-STATE-LIP-MASK-02	Rose	#b8697d	100	\N	/media/products/shades/dream-state-lip-mask-rose.webp	1	t	KALI0000000080
81	24	DREAM-STATE-LIP-MASK-03	Plum	#865066	100	\N	/media/products/shades/dream-state-lip-mask-plum.webp	2	t	KALI0000000081
82	25	SOFT-STATIC-EYE-PALETTE-01	Moon	#ead3cf	100	\N	/media/products/shades/soft-static-eye-palette-moon.webp	0	t	KALI0000000082
83	25	SOFT-STATIC-EYE-PALETTE-02	Taupe	#c59691	100	\N	/media/products/shades/soft-static-eye-palette-taupe.webp	1	t	KALI0000000083
84	25	SOFT-STATIC-EYE-PALETTE-03	Mauve	#9e626d	100	\N	/media/products/shades/soft-static-eye-palette-mauve.webp	2	t	KALI0000000084
85	25	SOFT-STATIC-EYE-PALETTE-04	Mulberry	#6f394e	100	\N	/media/products/shades/soft-static-eye-palette-mulberry.webp	3	t	KALI0000000085
86	25	SOFT-STATIC-EYE-PALETTE-05	Graphite	#382b32	100	\N	/media/products/shades/soft-static-eye-palette-graphite.webp	4	t	KALI0000000086
87	26	FRAME-SET-BROW-GEL-01	Taupe	#b18b76	100	\N	/media/products/shades/frame-set-brow-gel-taupe.webp	0	t	KALI0000000087
88	26	FRAME-SET-BROW-GEL-02	Soft Brown	#80604f	100	\N	/media/products/shades/frame-set-brow-gel-soft-brown.webp	1	t	KALI0000000088
89	26	FRAME-SET-BROW-GEL-03	Deep Brown	#563d33	100	\N	/media/products/shades/frame-set-brow-gel-deep-brown.webp	2	t	KALI0000000089
90	26	FRAME-SET-BROW-GEL-04	Black	#302522	100	\N	/media/products/shades/frame-set-brow-gel-black.webp	3	t	KALI0000000090
91	27	AWAKE-LINE-EYE-PENCIL-01	Ivory	#f1d8c3	100	\N	/media/products/shades/awake-line-eye-pencil-ivory.webp	0	t	KALI0000000091
92	27	AWAKE-LINE-EYE-PENCIL-02	Peach	#ddba9d	100	\N	/media/products/shades/awake-line-eye-pencil-peach.webp	1	t	KALI0000000092
93	27	AWAKE-LINE-EYE-PENCIL-03	Caramel	#b98b6d	100	\N	/media/products/shades/awake-line-eye-pencil-caramel.webp	2	t	KALI0000000093
94	28	BARRIER-CLOUD-CREAM-STD	Default	\N	100	\N	/media/products/barrier-cloud-cream.webp	0	t	KALI0000000094
95	29	QUIET-WATER-ESSENCE-STD	Default	\N	100	\N	/media/products/quiet-water-essence.webp	0	t	KALI0000000095
96	30	DAYLIGHT-VEIL-SPF-STD	Default	\N	100	\N	/media/products/daylight-veil-spf.webp	0	t	KALI0000000096
97	31	SAFFRON-ARC-TOTE-01	Wine	#6b1f35	100	\N	/media/products/bags/saffron-arc-tote-wine.webp	0	t	KALI0000000097
98	31	SAFFRON-ARC-TOTE-02	Taupe	#a98d7b	100	\N	/media/products/bags/saffron-arc-tote-taupe.webp	1	t	KALI0000000098
99	31	SAFFRON-ARC-TOTE-03	Black	#1b181a	100	\N	/media/products/bags/saffron-arc-tote-black.webp	2	t	KALI0000000099
100	32	MIRA-CRESCENT-SHOULDER-BAG-01	Blush	#d49aa5	100	\N	/media/products/bags/mira-crescent-shoulder-bag-blush.webp	0	t	KALI0000000100
101	32	MIRA-CRESCENT-SHOULDER-BAG-02	Ivory	#eadfce	100	\N	/media/products/bags/mira-crescent-shoulder-bag-ivory.webp	1	t	KALI0000000101
102	32	MIRA-CRESCENT-SHOULDER-BAG-03	Berry	#7b2743	100	\N	/media/products/bags/mira-crescent-shoulder-bag-berry.webp	2	t	KALI0000000102
103	33	NOOR-MINI-TOP-HANDLE-01	Cherry	#a92f46	100	\N	/media/products/bags/noor-mini-top-handle-cherry.webp	0	t	KALI0000000103
104	33	NOOR-MINI-TOP-HANDLE-02	Camel	#b88458	100	\N	/media/products/bags/noor-mini-top-handle-camel.webp	1	t	KALI0000000104
105	33	NOOR-MINI-TOP-HANDLE-03	Midnight	#242631	100	\N	/media/products/bags/noor-mini-top-handle-midnight.webp	2	t	KALI0000000105
106	34	LOTUS-FOLD-CROSSBODY-01	Plum	#6d3148	100	\N	/media/products/bags/lotus-fold-crossbody-plum.webp	0	t	KALI0000000106
107	34	LOTUS-FOLD-CROSSBODY-02	Rose	#c57588	100	\N	/media/products/bags/lotus-fold-crossbody-rose.webp	1	t	KALI0000000107
108	34	LOTUS-FOLD-CROSSBODY-03	Espresso	#4b3027	100	\N	/media/products/bags/lotus-fold-crossbody-espresso.webp	2	t	KALI0000000108
109	35	ASTER-CHAIN-BAG-01	Gold	#c2a46b	100	\N	/media/products/bags/aster-chain-bag-gold.webp	0	t	KALI0000000109
110	35	ASTER-CHAIN-BAG-02	Pearl	#e6ded0	100	\N	/media/products/bags/aster-chain-bag-pearl.webp	1	t	KALI0000000110
111	35	ASTER-CHAIN-BAG-03	Black	#191719	100	\N	/media/products/bags/aster-chain-bag-black.webp	2	t	KALI0000000111
112	36	RANI-SOFT-HOBO-01	Oxblood	#6c1d33	100	\N	/media/products/bags/rani-soft-hobo-oxblood.webp	0	t	KALI0000000112
113	36	RANI-SOFT-HOBO-02	Moss	#66705b	100	\N	/media/products/bags/rani-soft-hobo-moss.webp	1	t	KALI0000000113
114	36	RANI-SOFT-HOBO-03	Sand	#c5aa8e	100	\N	/media/products/bags/rani-soft-hobo-sand.webp	2	t	KALI0000000114
115	37	ELARA-BUCKET-BAG-01	Cream	#e8dbc5	100	\N	/media/products/bags/elara-bucket-bag-cream.webp	0	t	KALI0000000115
116	37	ELARA-BUCKET-BAG-02	Terracotta	#a45d47	100	\N	/media/products/bags/elara-bucket-bag-terracotta.webp	1	t	KALI0000000116
117	37	ELARA-BUCKET-BAG-03	Cocoa	#5b3b31	100	\N	/media/products/bags/elara-bucket-bag-cocoa.webp	2	t	KALI0000000117
118	38	ZEPHYR-WOVEN-CLUTCH-01	Raspberry	#a72c58	100	\N	/media/products/bags/zephyr-woven-clutch-raspberry.webp	0	t	KALI0000000118
119	38	ZEPHYR-WOVEN-CLUTCH-02	Champagne	#d2b486	100	\N	/media/products/bags/zephyr-woven-clutch-champagne.webp	1	t	KALI0000000119
120	38	ZEPHYR-WOVEN-CLUTCH-03	Onyx	#232023	100	\N	/media/products/bags/zephyr-woven-clutch-onyx.webp	2	t	KALI0000000120
121	39	AMARA-DAY-SATCHEL-01	Navy	#27334c	100	\N	/media/products/bags/amara-day-satchel-navy.webp	0	t	KALI0000000121
122	39	AMARA-DAY-SATCHEL-02	Cognac	#9a5d36	100	\N	/media/products/bags/amara-day-satchel-cognac.webp	1	t	KALI0000000122
123	39	AMARA-DAY-SATCHEL-03	Bone	#ded4c5	100	\N	/media/products/bags/amara-day-satchel-bone.webp	2	t	KALI0000000123
124	40	VEDA-EVENING-MINAUDIERE-01	Ruby	#9f1f3e	100	\N	/media/products/bags/veda-evening-minaudiere-ruby.webp	0	t	KALI0000000124
125	40	VEDA-EVENING-MINAUDIERE-02	Silver	#aeb0b5	100	\N	/media/products/bags/veda-evening-minaudiere-silver.webp	1	t	KALI0000000125
126	40	VEDA-EVENING-MINAUDIERE-03	Black	#171518	100	\N	/media/products/bags/veda-evening-minaudiere-black.webp	2	t	KALI0000000126
127	41	SOLSTICE-PEARL-HOOPS-STD	Default	\N	100	\N	/media/products/jewelry/solstice-pearl-hoops.webp	0	t	KALI0000000127
128	42	MIRA-SCULPTED-CUFF-STD	Default	\N	100	\N	/media/products/jewelry/mira-sculpted-cuff.webp	0	t	KALI0000000128
129	43	NOOR-LAYERED-PENDANT-STD	Default	\N	100	\N	/media/products/jewelry/noor-layered-pendant.webp	0	t	KALI0000000129
130	44	ASTER-DROP-EARRINGS-STD	Default	\N	100	\N	/media/products/jewelry/aster-drop-earrings.webp	0	t	KALI0000000130
131	45	RANI-SIGNET-RING-STD	Default	\N	100	\N	/media/products/jewelry/rani-signet-ring.webp	0	t	KALI0000000131
132	46	ELARA-TENNIS-NECKLACE-STD	Default	\N	100	\N	/media/products/jewelry/elara-tennis-necklace.webp	0	t	KALI0000000132
133	47	LOTUS-CHAIN-BRACELET-STD	Default	\N	100	\N	/media/products/jewelry/lotus-chain-bracelet.webp	0	t	KALI0000000133
134	48	ZEPHYR-EAR-CLIMBERS-STD	Default	\N	100	\N	/media/products/jewelry/zephyr-ear-climbers.webp	0	t	KALI0000000134
135	49	AMARA-DOME-RING-STD	Default	\N	100	\N	/media/products/jewelry/amara-dome-ring.webp	0	t	KALI0000000135
136	50	VEDA-LARIAT-NECKLACE-STD	Default	\N	100	\N	/media/products/jewelry/veda-lariat-necklace.webp	0	t	KALI0000000136
137	51	KALI-GIFT-E	E-gift card	\N	0	\N	\N	0	t	KALI0000000137
138	51	KALI-GIFT-CARD	Printed gift card	\N	100	\N	\N	1	t	KALI0000000138
139	52	KALI-VIP	Annual membership	\N	0	\N	\N	0	t	KALI0000000139
\.


--
-- Data for Name: products; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.products (id, slug, name, description, product_type, price_cents, old_price_cents, badge, tone, shape, category, brand_id, kind, wear_type, specs, routine_step, pao_months, mini_of_id, contains, credit_cents, ingredients, finish, skin_types, tags, replenish_days, announced_at, is_new, is_bestseller, image_url, blurhash, subtitle, what_it_does, how_to_use, rating, review_count, sort, active, shade_names) FROM stdin;
1	electric-petal-lip-oil	Electric Petal Lip Oil	High-performance electric petal lip oil made with skin-first ingredients.	Cushioning glass-shine oil - 7 ml	3000	\N	New	blush	tube	Lips	1	product	\N	[]	\N	\N	\N	[]	0	["Hydrogenated Polyisobutene", "Ricinus Communis Seed Oil", "Squalane", "Jojoba Esters", "Tocopherol", "CI 15850"]	gloss	[]	["vegan", "hydrating"]	75	2026-10-08 07:40:35.192097+00	t	f	/media/products/electric-petal-lip-oil.webp	\N	Cushioning glass-shine oil - 7 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	20	t	[]
2	ritual-rouge-lipstick	Ritual Rouge Lipstick	High-performance ritual rouge lipstick made with skin-first ingredients.	Satin statement colour - 3.8 g	3400	\N	New	berry	stick	Lips	1	product	\N	[]	\N	\N	\N	[]	0	["Octyldodecanol", "Candelilla Wax", "Castor Seed Oil", "Silica", "Tocopherol", "CI 15850", "CI 77491"]	satin	[]	["vegan", "long-wear"]	100	2026-10-08 07:40:35.194674+00	t	t	/media/products/ritual-rouge-lipstick.webp	\N	Satin statement colour - 3.8 g	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	21	t	[]
3	mirror-skin-concealer	Mirror Skin Concealer	High-performance mirror skin concealer made with skin-first ingredients.	Flexible serum concealer - 8 ml	3600	\N	New	porcelain	bottle	Face	1	product	\N	[]	\N	\N	\N	[]	0	["Aqua", "Dimethicone", "Glycerin", "Squalane", "Niacinamide", "Silica", "Phenoxyethanol", "CI 77891", "CI 77491", "CI 77492"]	natural	["all"]	["vegan", "fragrance-free", "complexion"]	60	2026-10-08 07:40:35.197078+00	t	f	/media/products/mirror-skin-concealer.webp	\N	Flexible serum concealer - 8 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	22	t	[]
4	afterglow-cream-blush	Afterglow Cream Blush	High-performance afterglow cream blush made with skin-first ingredients.	Luminous melt-in colour - 7 g	3800	\N	New	coral	compact	Face	1	product	\N	[]	\N	\N	\N	[]	0	["Caprylic/Capric Triglyceride", "Squalane", "Silica", "Candelilla Wax", "Tocopherol", "CI 15850", "CI 77491"]	dewy	["all"]	["vegan", "cream"]	120	2026-10-08 07:40:35.198748+00	t	f	/media/products/afterglow-cream-blush.webp	\N	Luminous melt-in colour - 7 g	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	23	t	[]
5	halo-melt-highlighter	Halo Melt Highlighter	High-performance halo melt highlighter made with skin-first ingredients.	Prismatic balm highlight - 8 g	4000	\N	Limited	champagne	stick	Face	1	product	\N	[]	\N	\N	\N	[]	0	["Caprylic/Capric Triglyceride", "Candelilla Wax", "Synthetic Fluorphlogopite", "Squalane", "Tocopherol", "CI 77891"]	shimmer	["all"]	["vegan", "cream"]	150	2026-10-08 07:40:35.200225+00	t	f	/media/products/halo-melt-highlighter.webp	\N	Prismatic balm highlight - 8 g	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	24	t	[]
6	night-garden-eye-palette	Night Garden Eye Palette	High-performance night garden eye palette made with skin-first ingredients.	Nine botanical neutrals - 12 g	4600	\N	Limited	berry	compact	Eyes	1	product	\N	[]	\N	\N	\N	[]	0	["Mica", "Talc", "Magnesium Stearate", "Dimethicone", "Caprylyl Glycol", "CI 77491", "CI 77499", "CI 77891"]	shimmer	[]	["vegan"]	180	2026-10-08 07:40:35.203355+00	t	f	/media/products/night-garden-eye-palette.webp	\N	Nine botanical neutrals - 12 g	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	25	t	[]
7	ink-bloom-mascara	Ink Bloom Mascara	High-performance ink bloom mascara made with skin-first ingredients.	Curved lift and definition - 10 ml	2900	\N	New	ink	tube	Eyes	1	product	\N	[]	\N	\N	\N	[]	0	["Aqua", "Carnauba Wax", "Acrylates Copolymer", "Glycerin", "Panthenol", "Phenoxyethanol", "CI 77499"]	natural	[]	["vegan", "smudge-proof"]	90	2026-10-08 07:40:35.203898+00	t	f	/media/products/ink-bloom-mascara.webp	\N	Curved lift and definition - 10 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	26	t	[]
8	dew-code-essence	Dew Code Essence	High-performance dew code essence made with skin-first ingredients.	Multi-weight hydration - 100 ml	4500	\N	Editors' pick	blush	bottle	Skin	1	product	\N	[]	\N	\N	\N	[]	0	["Aqua", "Glycerin", "Propanediol", "Niacinamide", "Sodium Hyaluronate", "Beta-Glucan", "Panthenol", "Phenoxyethanol"]	dewy	["all"]	["vegan", "fragrance-free"]	50	2026-10-08 07:40:35.204337+00	t	f	/media/products/dew-code-essence.webp	\N	Multi-weight hydration - 100 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	27	t	[]
9	barrier-bloom-cream	Barrier Bloom Cream	High-performance barrier bloom cream made with skin-first ingredients.	Peptide-ceramide comfort - 50 ml	5200	\N	New	milk	jar	Skin	1	product	\N	[]	\N	\N	\N	[]	0	["Aqua", "Glycerin", "Squalane", "Cetearyl Alcohol", "Ceramide NP", "Peptides", "Panthenol", "Allantoin", "Phenoxyethanol"]	natural	["dry", "normal", "sensitive"]	["vegan", "fragrance-free"]	45	2026-10-08 07:40:35.208244+00	t	t	/media/products/barrier-bloom-cream.webp	\N	Peptide-ceramide comfort - 50 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	28	t	[]
10	daybreak-spf-serum	Daybreak SPF Serum	High-performance daybreak spf serum made with skin-first ingredients.	Invisible daily SPF 50 - 40 ml	4900	\N	New	porcelain	bottle	Skin	1	product	\N	[]	\N	\N	\N	[]	0	["Aqua", "Zinc Oxide", "Caprylic/Capric Triglyceride", "Niacinamide", "Glycerin", "Squalane", "Tocopherol", "Phenoxyethanol"]	natural	["all"]	["spf", "vegan", "fragrance-free"]	45	2026-10-08 07:40:35.208867+00	t	f	/media/products/daybreak-spf-serum.webp	\N	Invisible daily SPF 50 - 40 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	29	t	[]
11	velvet-veil-foundation	Velvet Veil Foundation	High-performance velvet veil foundation made with skin-first ingredients.	Second-skin satin finish · 30 ml	4200	\N	Bestseller	porcelain	bottle	Face	1	product	\N	[]	\N	\N	\N	[]	0	["Aqua", "Dimethicone", "Cyclopentasiloxane", "Glycerin", "Butylene Glycol", "Squalane", "Ceramide NP", "Tocopherol", "Phenoxyethanol", "CI 77891", "CI 77491", "CI 77492", "CI 77499"]	satin	["all"]	["vegan", "fragrance-free", "buildable", "complexion"]	60	2026-10-08 07:40:35.211111+00	f	t	/media/products/shades/velvet-veil-foundation-porcelain-01.webp	\N	Second-skin satin finish · 30 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	0	t	[]
12	after-dark-lip-colour	After Dark Lip Colour	High-performance after dark lip colour made with skin-first ingredients.	Soft-matte lipstick · 3.8 g	2800	\N	New	berry	stick	Lips	1	product	\N	[]	\N	\N	\N	[]	0	["Octyldodecanol", "Euphorbia Cerifera (Candelilla) Wax", "Polyglyceryl-3 Diisostearate", "Ricinus Communis (Castor) Seed Oil", "Silica", "Tocopherol", "Aroma", "CI 15850", "CI 77491", "CI 77891"]	matte	[]	["vegan", "long-wear"]	90	2026-10-08 07:40:35.213033+00	t	f	/media/products/shades/after-dark-lip-colour-rebel-rose.webp	\N	Soft-matte lipstick · 3.8 g	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	1	t	[]
13	noir-lash-mascara	Noir Lash Mascara	High-performance noir lash mascara made with skin-first ingredients.	Lifting tubing mascara · 10 ml	2600	\N	\N	ink	tube	Eyes	1	product	\N	[]	\N	\N	\N	[]	0	["Aqua", "Copernicia Cerifera (Carnauba) Wax", "Acrylates Copolymer", "Glycerin", "Stearic Acid", "Panthenol", "Phenoxyethanol", "CI 77499"]	\N	[]	["vegan", "smudge-proof"]	90	2026-10-08 07:40:35.213531+00	f	f	/media/products/noir-lash-mascara.webp	\N	Lifting tubing mascara · 10 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	2	t	[]
14	glass-skin-serum	Glass Skin Serum	High-performance glass skin serum made with skin-first ingredients.	Barrier glow concentrate · 30 ml	4800	\N	Editors' pick	chrome	dropper	Skin	1	product	\N	[]	\N	\N	\N	[]	0	["Aqua", "Niacinamide", "Glycerin", "Sodium Hyaluronate", "Panthenol", "Squalane", "Allantoin", "Ceramide NP", "Phenoxyethanol", "Ethylhexylglycerin"]	dewy	["dry", "normal", "combination", "sensitive"]	["vegan", "fragrance-free"]	45	2026-10-08 07:40:35.214017+00	f	t	/media/products/glass-skin-serum.webp	\N	Barrier glow concentrate · 30 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	3	t	[]
15	flush-code-blush	Flush Code Blush	High-performance flush code blush made with skin-first ingredients.	Cream-to-powder colour · 7 g	3200	\N	\N	coral	compact	Face	1	product	\N	[]	\N	\N	\N	[]	0	["Caprylic/Capric Triglyceride", "Silica", "Dimethicone", "Octyldodecanol", "Tocopherol", "CI 15850", "CI 77491", "CI 77891"]	satin	["all"]	["vegan", "cream"]	120	2026-10-08 07:40:35.215481+00	t	f	/media/products/shades/flush-code-blush-flushed.webp	\N	Cream-to-powder colour · 7 g	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	4	t	[]
16	moon-milk-cleanser	Moon Milk Cleanser	High-performance moon milk cleanser made with skin-first ingredients.	Calming cream cleanse · 120 ml	3400	\N	\N	milk	bottle	Skin	1	product	\N	[]	\N	\N	\N	[]	0	["Aqua", "Glycerin", "Cetearyl Alcohol", "Caprylic/Capric Triglyceride", "Avena Sativa (Oat) Kernel Extract", "Butyrospermum Parkii (Shea) Butter", "Sodium Cocoyl Glutamate", "Phenoxyethanol"]	\N	["dry", "sensitive", "normal"]	["fragrance-free"]	60	2026-10-08 07:40:35.215945+00	f	f	/media/products/moon-milk-cleanser.webp	\N	Calming cream cleanse · 120 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	5	t	[]
17	optic-ink-liner	Optic Ink Liner	High-performance optic ink liner made with skin-first ingredients.	24-hour precision pen · 1 ml	2200	\N	Award winner	carbon	tube	Eyes	1	product	\N	[]	\N	\N	\N	[]	0	["Aqua", "Styrene/Acrylates Copolymer", "Butylene Glycol", "Alcohol Denat.", "Phenoxyethanol", "CI 77266"]	matte	[]	["vegan", "long-wear"]	90	2026-10-08 07:40:35.216366+00	f	t	/media/products/optic-ink-liner.webp	\N	24-hour precision pen · 1 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	6	t	[]
18	cloud-kiss-balm	Cloud Kiss Balm	High-performance cloud kiss balm made with skin-first ingredients.	Peptide lip treatment · 12 ml	2400	\N	\N	blush	jar	Lips	1	product	\N	[]	\N	\N	\N	[]	0	["Ricinus Communis (Castor) Seed Oil", "Butyrospermum Parkii (Shea) Butter", "Euphorbia Cerifera (Candelilla) Wax", "Squalane", "Palmitoyl Tripeptide-1", "Tocopherol", "CI 15850"]	sheer	[]	["fragrance-free"]	60	2026-10-08 07:40:35.217504+00	t	f	/media/products/shades/cloud-kiss-balm-powder.webp	\N	Peptide lip treatment · 12 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	7	t	[]
19	bare-light-skin-tint	Bare Light Skin Tint	High-performance bare light skin tint made with skin-first ingredients.	Sheer mineral tint · 35 ml	3800	\N	New	porcelain	tube	Face	1	product	\N	[]	\N	\N	\N	[]	0	["Aqua", "Caprylic/Capric Triglyceride", "Glycerin", "Squalane", "Niacinamide", "Silica", "Phenoxyethanol", "CI 77891", "CI 77491", "CI 77492", "CI 77499"]	dewy	["dry", "normal", "combination"]	["vegan", "fragrance-free", "complexion"]	60	2026-10-08 07:40:35.219325+00	t	f	/media/products/shades/bare-light-skin-tint-ivory-02.webp	\N	Sheer mineral tint · 35 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	8	t	[]
20	soft-focus-sculpt-stick	Soft Focus Sculpt Stick	High-performance soft focus sculpt stick made with skin-first ingredients.	Cream contour balm · 8 g	3000	\N	\N	cocoa	stick	Face	1	product	\N	[]	\N	\N	\N	[]	0	["Caprylic/Capric Triglyceride", "Euphorbia Cerifera (Candelilla) Wax", "Dimethicone", "Silica", "Tocopherol", "CI 77491", "CI 77492", "CI 77499"]	matte	["all"]	["vegan", "cream", "contour"]	120	2026-10-08 07:40:35.220871+00	f	f	/media/products/shades/soft-focus-sculpt-stick-soft-tan.webp	\N	Cream contour balm · 8 g	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	9	t	[]
21	halo-light-powder	Halo Light Powder	High-performance halo light powder made with skin-first ingredients.	Weightless luminous powder · 9 g	3600	\N	Bestseller	champagne	compact	Face	1	product	\N	[]	\N	\N	\N	[]	0	["Mica", "Talc", "Zinc Stearate", "Dimethicone", "Caprylyl Glycol", "Tocopherol", "CI 77891", "CI 77491"]	shimmer	["oily", "combination", "normal"]	["vegan", "complexion"]	120	2026-10-08 07:40:35.222445+00	f	t	/media/products/shades/halo-light-powder-pearl.webp	\N	Weightless luminous powder · 9 g	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	10	t	[]
22	vinyl-dream-gloss	Vinyl Dream Gloss	High-performance vinyl dream gloss made with skin-first ingredients.	Glass-shine lip colour · 6 ml	2500	\N	New	berry	tube	Lips	1	product	\N	[]	\N	\N	\N	[]	0	["Hydrogenated Polyisobutene", "Ricinus Communis (Castor) Seed Oil", "Silica Dimethyl Silylate", "Tocopherol", "Aroma", "CI 15850", "CI 77891"]	gloss	[]	["vegan"]	90	2026-10-08 07:40:35.223912+00	t	f	/media/products/shades/vinyl-dream-gloss-pink-glass.webp	\N	Glass-shine lip colour · 6 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	11	t	[]
23	line-and-define-pencil	Line & Define Lip Pencil	High-performance line & define lip pencil made with skin-first ingredients.	Cream precision liner · 1.2 g	1900	\N	\N	rosewood	pencil	Lips	1	product	\N	[]	\N	\N	\N	[]	0	["Hydrogenated Vegetable Oil", "Euphorbia Cerifera (Candelilla) Wax", "Octyldodecanol", "Silica", "Tocopherol", "CI 77491", "CI 15850"]	matte	[]	["vegan", "long-wear"]	120	2026-10-08 07:40:35.225335+00	f	f	/media/products/shades/line-and-define-pencil-nude-rose.webp	\N	Cream precision liner · 1.2 g	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	12	t	[]
24	dream-state-lip-mask	Dream State Lip Mask	High-performance dream state lip mask made with skin-first ingredients.	Overnight recovery mask · 15 ml	2700	\N	Editors' pick	blush	jar	Lips	1	product	\N	[]	\N	\N	\N	[]	0	["Petrolatum", "Butyrospermum Parkii (Shea) Butter", "Squalane", "Prunus Amygdalus Dulcis (Sweet Almond) Oil", "Tocopherol", "Palmitoyl Tripeptide-1"]	sheer	[]	["fragrance-free"]	60	2026-10-08 07:40:35.226573+00	f	t	/media/products/shades/dream-state-lip-mask-bare.webp	\N	Overnight recovery mask · 15 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	13	t	[]
25	soft-static-eye-palette	Soft Static Eye Palette	High-performance soft static eye palette made with skin-first ingredients.	Nine modern neutrals · 12 g	4600	\N	Limited	berry	compact	Eyes	1	product	\N	[]	\N	\N	\N	[]	0	["Mica", "Talc", "Magnesium Stearate", "Dimethicone", "Caprylyl Glycol", "CI 77491", "CI 77499", "CI 77891"]	shimmer	[]	["vegan"]	180	2026-10-08 07:40:35.228288+00	t	f	/media/products/shades/soft-static-eye-palette-moon.webp	\N	Nine modern neutrals · 12 g	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	14	t	[]
26	frame-set-brow-gel	Frame Set Brow Gel	High-performance frame set brow gel made with skin-first ingredients.	Flexible hold brow tint · 5 ml	2300	\N	\N	carbon	tube	Eyes	1	product	\N	[]	\N	\N	\N	[]	0	["Aqua", "Glycerin", "Acrylates Copolymer", "Panthenol", "Phenoxyethanol", "CI 77491", "CI 77499"]	natural	[]	["vegan", "long-wear"]	90	2026-10-08 07:40:35.229813+00	f	f	/media/products/shades/frame-set-brow-gel-taupe.webp	\N	Flexible hold brow tint · 5 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	15	t	[]
27	awake-line-eye-pencil	Awake Line Eye Pencil	High-performance awake line eye pencil made with skin-first ingredients.	Brightening waterline pencil · 1.1 g	2000	\N	\N	porcelain	pencil	Eyes	1	product	\N	[]	\N	\N	\N	[]	0	["Hydrogenated Vegetable Oil", "Euphorbia Cerifera (Candelilla) Wax", "Mica", "Tocopherol", "CI 77891", "CI 77491"]	satin	[]	["vegan"]	120	2026-10-08 07:40:35.230914+00	f	f	/media/products/shades/awake-line-eye-pencil-ivory.webp	\N	Brightening waterline pencil · 1.1 g	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	16	t	[]
28	barrier-cloud-cream	Barrier Cloud Cream	High-performance barrier cloud cream made with skin-first ingredients.	Ceramide comfort cream · 50 ml	4400	\N	Bestseller	milk	jar	Skin	1	product	\N	[]	\N	\N	\N	[]	0	["Aqua", "Glycerin", "Squalane", "Cetearyl Alcohol", "Ceramide NP", "Ceramide AP", "Phytosphingosine", "Cholesterol", "Panthenol", "Phenoxyethanol"]	natural	["dry", "sensitive", "normal"]	["fragrance-free"]	45	2026-10-08 07:40:35.231389+00	f	t	/media/products/barrier-cloud-cream.webp	\N	Ceramide comfort cream · 50 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	17	t	[]
29	quiet-water-essence	Quiet Water Essence	High-performance quiet water essence made with skin-first ingredients.	Milky hydration essence · 100 ml	3900	\N	New	milk	bottle	Skin	1	product	\N	[]	\N	\N	\N	[]	0	["Aqua", "Glycerin", "Propanediol", "Sodium Hyaluronate", "Centella Asiatica Extract", "Allantoin", "Phenoxyethanol"]	dewy	["all"]	["vegan", "fragrance-free"]	45	2026-10-08 07:40:35.231871+00	t	f	/media/products/quiet-water-essence.webp	\N	Milky hydration essence · 100 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	18	t	[]
30	daylight-veil-spf	Daylight Veil SPF 40	High-performance daylight veil spf 40 made with skin-first ingredients.	Invisible daily sunscreen · 50 ml	3500	\N	\N	porcelain	tube	Skin	1	product	\N	[]	\N	\N	\N	[]	0	["Aqua", "Zinc Oxide", "Caprylic/Capric Triglyceride", "Glycerin", "Dimethicone", "Tocopherol", "Phenoxyethanol"]	natural	["all"]	["spf", "vegan", "fragrance-free"]	45	2026-10-08 07:40:35.232305+00	f	f	/media/products/daylight-veil-spf.webp	\N	Invisible daily sunscreen · 50 ml	Balances immediate colour payoff with a seamless, flexible finish. The formula wears evenly and layers without heaviness.	Start with less than you think. Press, blend and build where you want more impact.	0	0	19	t	[]
31	saffron-arc-tote	Saffron Arc Tote	Structured leather tote with considered proportions, tactile construction and Kali's signature rose-gold details.	Structured leather tote	17800	\N	New	berry	tote	Bags	1	product	\N	[]	\N	\N	\N	[]	0	["Responsibly sourced leather", "Cotton twill lining", "Rose-gold plated hardware"]	grained leather	[]	["accessory", "handbag", "structured"]	\N	2026-10-08 07:40:35.233408+00	t	f	/media/products/bags/saffron-arc-tote-wine.webp	\N	Structured leather tote	Carries the day with a practical interior, comfortable proportions and a polished silhouette.	Store filled with tissue between wears and protect from prolonged moisture, heat and direct sunlight.	0	0	30	t	[]
32	mira-crescent-shoulder-bag	Mira Crescent Shoulder Bag	Curved leather shoulder bag with considered proportions, tactile construction and Kali's signature rose-gold details.	Curved leather shoulder bag	14800	\N	New	blush	shoulder-bag	Bags	1	product	\N	[]	\N	\N	\N	[]	0	["Responsibly sourced leather", "Recycled microfiber lining", "Rose-gold plated hardware"]	smooth leather	[]	["accessory", "handbag", "shoulder bag"]	\N	2026-10-08 07:40:35.234702+00	t	f	/media/products/bags/mira-crescent-shoulder-bag-blush.webp	\N	Curved leather shoulder bag	Carries the day with a practical interior, comfortable proportions and a polished silhouette.	Store filled with tissue between wears and protect from prolonged moisture, heat and direct sunlight.	0	0	31	t	[]
33	noor-mini-top-handle	Noor Mini Top Handle	Architectural mini top-handle bag with considered proportions, tactile construction and Kali's signature rose-gold details.	Architectural mini top-handle bag	13800	\N	New	cherry	top-handle	Bags	1	product	\N	[]	\N	\N	\N	[]	0	["Responsibly sourced leather", "Cotton twill lining", "Rose-gold plated hardware"]	smooth leather	[]	["accessory", "handbag", "mini bag"]	\N	2026-10-08 07:40:35.235828+00	t	f	/media/products/bags/noor-mini-top-handle-cherry.webp	\N	Architectural mini top-handle bag	Carries the day with a practical interior, comfortable proportions and a polished silhouette.	Store filled with tissue between wears and protect from prolonged moisture, heat and direct sunlight.	0	0	32	t	[]
34	lotus-fold-crossbody	Lotus Fold Crossbody	Folded leather crossbody with considered proportions, tactile construction and Kali's signature rose-gold details.	Folded leather crossbody	12800	\N	\N	plum	crossbody	Bags	1	product	\N	[]	\N	\N	\N	[]	0	["Responsibly sourced leather", "Recycled microfiber lining", "Rose-gold plated hardware"]	smooth leather	[]	["accessory", "handbag", "crossbody"]	\N	2026-10-08 07:40:35.23699+00	f	f	/media/products/bags/lotus-fold-crossbody-plum.webp	\N	Folded leather crossbody	Carries the day with a practical interior, comfortable proportions and a polished silhouette.	Store filled with tissue between wears and protect from prolonged moisture, heat and direct sunlight.	0	0	33	t	[]
35	aster-chain-bag	Aster Chain Bag	Quilted evening chain bag with considered proportions, tactile construction and Kali's signature rose-gold details.	Quilted evening chain bag	15800	\N	Editors' pick	gold	chain-bag	Bags	1	product	\N	[]	\N	\N	\N	[]	0	["Quilted responsibly sourced leather", "Cotton twill lining", "Rose-gold plated chain"]	quilted leather	[]	["accessory", "handbag", "evening"]	\N	2026-10-08 07:40:35.238155+00	f	t	/media/products/bags/aster-chain-bag-gold.webp	\N	Quilted evening chain bag	Carries the day with a practical interior, comfortable proportions and a polished silhouette.	Store filled with tissue between wears and protect from prolonged moisture, heat and direct sunlight.	0	0	34	t	[]
36	rani-soft-hobo	Rani Soft Hobo	Supple crescent hobo bag with considered proportions, tactile construction and Kali's signature rose-gold details.	Supple crescent hobo bag	16800	\N	\N	oxblood	hobo	Bags	1	product	\N	[]	\N	\N	\N	[]	0	["Supple responsibly sourced leather", "Recycled microfiber lining", "Rose-gold plated hardware"]	supple leather	[]	["accessory", "handbag", "hobo"]	\N	2026-10-08 07:40:35.239274+00	f	f	/media/products/bags/rani-soft-hobo-oxblood.webp	\N	Supple crescent hobo bag	Carries the day with a practical interior, comfortable proportions and a polished silhouette.	Store filled with tissue between wears and protect from prolonged moisture, heat and direct sunlight.	0	0	35	t	[]
37	elara-bucket-bag	Elara Bucket Bag	Drawstring leather bucket bag with considered proportions, tactile construction and Kali's signature rose-gold details.	Drawstring leather bucket bag	15200	\N	\N	cream	bucket-bag	Bags	1	product	\N	[]	\N	\N	\N	[]	0	["Responsibly sourced leather", "Cotton twill lining", "Rose-gold plated hardware"]	grained leather	[]	["accessory", "handbag", "bucket bag"]	\N	2026-10-08 07:40:35.24045+00	f	f	/media/products/bags/elara-bucket-bag-cream.webp	\N	Drawstring leather bucket bag	Carries the day with a practical interior, comfortable proportions and a polished silhouette.	Store filled with tissue between wears and protect from prolonged moisture, heat and direct sunlight.	0	0	36	t	[]
38	zephyr-woven-clutch	Zephyr Woven Clutch	Handwoven leather clutch with considered proportions, tactile construction and Kali's signature rose-gold details.	Handwoven leather clutch	11800	\N	Limited	raspberry	clutch	Bags	1	product	\N	[]	\N	\N	\N	[]	0	["Handwoven responsibly sourced leather", "Recycled microfiber lining", "Rose-gold plated hardware"]	woven leather	[]	["accessory", "handbag", "clutch"]	\N	2026-10-08 07:40:35.241597+00	t	f	/media/products/bags/zephyr-woven-clutch-raspberry.webp	\N	Handwoven leather clutch	Carries the day with a practical interior, comfortable proportions and a polished silhouette.	Store filled with tissue between wears and protect from prolonged moisture, heat and direct sunlight.	0	0	37	t	[]
39	amara-day-satchel	Amara Day Satchel	Polished everyday satchel with considered proportions, tactile construction and Kali's signature rose-gold details.	Polished everyday satchel	18800	\N	Bestseller	navy	satchel	Bags	1	product	\N	[]	\N	\N	\N	[]	0	["Responsibly sourced leather", "Cotton twill lining", "Rose-gold plated hardware"]	grained leather	[]	["accessory", "handbag", "satchel"]	\N	2026-10-08 07:40:35.242845+00	f	t	/media/products/bags/amara-day-satchel-navy.webp	\N	Polished everyday satchel	Carries the day with a practical interior, comfortable proportions and a polished silhouette.	Store filled with tissue between wears and protect from prolonged moisture, heat and direct sunlight.	0	0	38	t	[]
40	veda-evening-minaudiere	Veda Evening Minaudiere	Sculptural evening minaudiere with considered proportions, tactile construction and Kali's signature rose-gold details.	Sculptural evening minaudiere	19800	\N	Limited	ruby	minaudiere	Bags	1	product	\N	[]	\N	\N	\N	[]	0	["Polished resin shell", "Recycled microfiber lining", "Rose-gold plated hardware"]	polished	[]	["accessory", "handbag", "evening"]	\N	2026-10-08 07:40:35.244074+00	t	f	/media/products/bags/veda-evening-minaudiere-ruby.webp	\N	Sculptural evening minaudiere	Carries the day with a practical interior, comfortable proportions and a polished silhouette.	Store filled with tissue between wears and protect from prolonged moisture, heat and direct sunlight.	0	0	39	t	[]
41	solstice-pearl-hoops	Solstice Pearl Hoops	Rose-gold hoops with freshwater pearls designed as an expressive finishing piece in Kali's signature rose-gold palette.	Rose-gold hoops with freshwater pearls	7800	\N	New	pearl	earrings	Jewelry	1	product	\N	[]	\N	\N	\N	[]	0	["Rose-gold vermeil", "Freshwater pearls", "Sterling silver posts"]	polished	[]	["accessory", "jewelry", "earrings", "pearls"]	\N	2026-10-08 07:40:35.244578+00	t	f	/media/products/jewelry/solstice-pearl-hoops.webp	\N	Rose-gold hoops with freshwater pearls	Adds light and sculptural detail while remaining comfortable enough for repeat wear.	Put on after fragrance and cosmetics. Wipe gently after wear and store separately in its Kali box.	0	0	40	t	[]
42	mira-sculpted-cuff	Mira Sculpted Cuff	Fluid rose-gold statement cuff designed as an expressive finishing piece in Kali's signature rose-gold palette.	Fluid rose-gold statement cuff	9600	\N	New	rose-gold	cuff	Jewelry	1	product	\N	[]	\N	\N	\N	[]	0	["Rose-gold vermeil", "Recycled sterling silver core"]	high polish	[]	["accessory", "jewelry", "bracelet"]	\N	2026-10-08 07:40:35.245032+00	t	f	/media/products/jewelry/mira-sculpted-cuff.webp	\N	Fluid rose-gold statement cuff	Adds light and sculptural detail while remaining comfortable enough for repeat wear.	Put on after fragrance and cosmetics. Wipe gently after wear and store separately in its Kali box.	0	0	41	t	[]
43	noor-layered-pendant	Noor Layered Pendant	Double-chain emblem pendant designed as an expressive finishing piece in Kali's signature rose-gold palette.	Double-chain emblem pendant	8800	\N	Bestseller	rose-gold	necklace	Jewelry	1	product	\N	[]	\N	\N	\N	[]	0	["Rose-gold vermeil", "Recycled sterling silver", "Lab-grown crystal"]	polished	[]	["accessory", "jewelry", "necklace"]	\N	2026-10-08 07:40:35.245444+00	f	t	/media/products/jewelry/noor-layered-pendant.webp	\N	Double-chain emblem pendant	Adds light and sculptural detail while remaining comfortable enough for repeat wear.	Put on after fragrance and cosmetics. Wipe gently after wear and store separately in its Kali box.	0	0	42	t	[]
44	aster-drop-earrings	Aster Drop Earrings	Botanical blush-stone drops designed as an expressive finishing piece in Kali's signature rose-gold palette.	Botanical blush-stone drops	9200	\N	New	blush	earrings	Jewelry	1	product	\N	[]	\N	\N	\N	[]	0	["Rose-gold vermeil", "Blush lab-grown stones", "Sterling silver posts"]	polished	[]	["accessory", "jewelry", "earrings"]	\N	2026-10-08 07:40:35.245968+00	t	f	/media/products/jewelry/aster-drop-earrings.webp	\N	Botanical blush-stone drops	Adds light and sculptural detail while remaining comfortable enough for repeat wear.	Put on after fragrance and cosmetics. Wipe gently after wear and store separately in its Kali box.	0	0	43	t	[]
45	rani-signet-ring	Rani Signet Ring	Emblem-engraved rose-gold signet designed as an expressive finishing piece in Kali's signature rose-gold palette.	Emblem-engraved rose-gold signet	6800	\N	\N	rose-gold	ring	Jewelry	1	product	\N	[]	\N	\N	\N	[]	0	["Rose-gold vermeil", "Recycled sterling silver core"]	high polish	[]	["accessory", "jewelry", "ring"]	\N	2026-10-08 07:40:35.246422+00	f	f	/media/products/jewelry/rani-signet-ring.webp	\N	Emblem-engraved rose-gold signet	Adds light and sculptural detail while remaining comfortable enough for repeat wear.	Put on after fragrance and cosmetics. Wipe gently after wear and store separately in its Kali box.	0	0	44	t	[]
46	elara-tennis-necklace	Elara Tennis Necklace	Crystal line necklace with blush centre designed as an expressive finishing piece in Kali's signature rose-gold palette.	Crystal line necklace with blush centre	11800	\N	Editors' pick	crystal	necklace	Jewelry	1	product	\N	[]	\N	\N	\N	[]	0	["Rose-gold vermeil", "Lab-grown clear and blush stones"]	pavé	[]	["accessory", "jewelry", "necklace", "crystal"]	\N	2026-10-08 07:40:35.246883+00	f	t	/media/products/jewelry/elara-tennis-necklace.webp	\N	Crystal line necklace with blush centre	Adds light and sculptural detail while remaining comfortable enough for repeat wear.	Put on after fragrance and cosmetics. Wipe gently after wear and store separately in its Kali box.	0	0	45	t	[]
47	lotus-chain-bracelet	Lotus Chain Bracelet	Rose-gold chain with emblem charm designed as an expressive finishing piece in Kali's signature rose-gold palette.	Rose-gold chain with emblem charm	7400	\N	\N	rose-gold	bracelet	Jewelry	1	product	\N	[]	\N	\N	\N	[]	0	["Rose-gold vermeil", "Recycled sterling silver core"]	polished	[]	["accessory", "jewelry", "bracelet"]	\N	2026-10-08 07:40:35.247312+00	f	f	/media/products/jewelry/lotus-chain-bracelet.webp	\N	Rose-gold chain with emblem charm	Adds light and sculptural detail while remaining comfortable enough for repeat wear.	Put on after fragrance and cosmetics. Wipe gently after wear and store separately in its Kali box.	0	0	46	t	[]
48	zephyr-ear-climbers	Zephyr Ear Climbers	Crystal rose-gold ear climbers designed as an expressive finishing piece in Kali's signature rose-gold palette.	Crystal rose-gold ear climbers	6400	\N	New	crystal	earrings	Jewelry	1	product	\N	[]	\N	\N	\N	[]	0	["Rose-gold vermeil", "Lab-grown crystals", "Sterling silver posts"]	pavé	[]	["accessory", "jewelry", "earrings", "crystal"]	\N	2026-10-08 07:40:35.247774+00	t	f	/media/products/jewelry/zephyr-ear-climbers.webp	\N	Crystal rose-gold ear climbers	Adds light and sculptural detail while remaining comfortable enough for repeat wear.	Put on after fragrance and cosmetics. Wipe gently after wear and store separately in its Kali box.	0	0	47	t	[]
49	amara-dome-ring	Amara Dome Ring	Sculpted dome ring with blush stone designed as an expressive finishing piece in Kali's signature rose-gold palette.	Sculpted dome ring with blush stone	7200	\N	\N	rose-gold	ring	Jewelry	1	product	\N	[]	\N	\N	\N	[]	0	["Rose-gold vermeil", "Recycled sterling silver", "Blush lab-grown stone"]	high polish	[]	["accessory", "jewelry", "ring"]	\N	2026-10-08 07:40:35.248233+00	f	f	/media/products/jewelry/amara-dome-ring.webp	\N	Sculpted dome ring with blush stone	Adds light and sculptural detail while remaining comfortable enough for repeat wear.	Put on after fragrance and cosmetics. Wipe gently after wear and store separately in its Kali box.	0	0	48	t	[]
50	veda-lariat-necklace	Veda Lariat Necklace	Leaf-and-crystal rose-gold lariat designed as an expressive finishing piece in Kali's signature rose-gold palette.	Leaf-and-crystal rose-gold lariat	10400	\N	Limited	rose-gold	necklace	Jewelry	1	product	\N	[]	\N	\N	\N	[]	0	["Rose-gold vermeil", "Recycled sterling silver", "Blush lab-grown crystal"]	polished	[]	["accessory", "jewelry", "necklace"]	\N	2026-10-08 07:40:35.248709+00	t	f	/media/products/jewelry/veda-lariat-necklace.webp	\N	Leaf-and-crystal rose-gold lariat	Adds light and sculptural detail while remaining comfortable enough for repeat wear.	Put on after fragrance and cosmetics. Wipe gently after wear and store separately in its Kali box.	0	0	49	t	[]
51	kali-gift-card	Kali Gift Card	A Kali gift card: emailed in minutes, or printed and posted.	Digital or printed gift card	2500	\N	\N	blush	compact	Gift cards	1	gift_card	\N	[]	\N	\N	\N	[]	0	[]	\N	[]	[]	\N	\N	f	f	/media/brand/kali-mark.png	\N	\N	\N	\N	0	0	9999	f	[]
52	kali-vip-membership	Kali Circle VIP	A year of member prices, free shipping and double points.	Annual membership	4900	\N	\N	blush	compact	Membership	1	membership	\N	[]	\N	\N	\N	[]	0	[]	\N	[]	[]	\N	\N	f	f	/media/brand/kali-mark.png	\N	\N	\N	\N	0	0	9999	f	[]
\.


--
-- Data for Name: referrals; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.referrals (id, referrer_id, referee_id, status, welcome_code, order_id, created_at, rewarded_at) FROM stdin;
\.


--
-- Data for Name: return_items; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.return_items (id, return_id, order_item_id, quantity, reason) FROM stdin;
\.


--
-- Data for Name: return_requests; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.return_requests (id, number, order_id, user_id, email, status, notes, resolution_note, refund_cents, refund_reference, restocked, created_at, updated_at) FROM stdin;
\.


--
-- Data for Name: review_photos; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.review_photos (id, review_id, url, sort) FROM stdin;
\.


--
-- Data for Name: review_votes; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.review_votes (id, review_id, voter_key) FROM stdin;
\.


--
-- Data for Name: reviews; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.reviews (id, product_id, user_id, author_name, rating, title, body, shade_hex, skin_tone, skin_type, verified_purchase, status, helpful_count, reply, created_at, moderated_at) FROM stdin;
\.


--
-- Data for Name: ritual_reminders; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.ritual_reminders (id, user_id, product_id, variant_id, order_id, due_at, status, sent_at, created_at) FROM stdin;
\.


--
-- Data for Name: saved_addresses; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.saved_addresses (id, user_id, label, first_name, last_name, address, apartment, city, region, postal_code, country, phone, is_default, created_at) FROM stdin;
\.


--
-- Data for Name: skin_checks; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.skin_checks (id, user_id, source, skin_type, concerns, scores, confidence, note, created_at) FROM stdin;
\.


--
-- Data for Name: staff_branches; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.staff_branches (user_id, branch_id) FROM stdin;
3	1
5	1
\.


--
-- Data for Name: staff_invitations; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.staff_invitations (id, email, token_hash, role_id, branch_ids, created_by, created_at, expires_at, used_at, revoked_at) FROM stdin;
1	shoaib4311859@gmail.com	0c3590759e8c36c0422749f888a2f93f9d9ec522baeebf96f3d4352724dfe00f	4	[1]	4	2026-10-09 09:23:58.617143+00	2026-10-11 09:23:58.614656+00	\N	2026-10-09 09:26:15.364693+00
2	jamshoaibanwar0033@gmail.com	98c7153172a0780b46498f6ed9d55d158195e828ac97a9e1d4dfe52f022b1cc1	4	[1]	4	2026-10-09 09:26:24.217405+00	2026-10-11 09:26:24.216388+00	\N	2026-10-09 09:27:46.512272+00
3	jamshoaibanwar0033@gmail.com	d49db7a240325c16ba01724f87583b8117825476047c5f1a2ab0d9410b29215b	4	[1]	4	2026-10-09 09:27:46.51379+00	2026-10-11 09:27:46.512272+00	\N	2026-10-09 09:27:51.741024+00
4	jamshoaibanwar0033@gmail.com	7ff823c630847713d365db30e627027a92cd811c05454f0c423d4d861a9749d1	4	[1]	4	2026-10-09 09:35:54.610119+00	2026-10-11 09:35:54.60857+00	\N	2026-10-09 09:48:41.226476+00
5	loriobell1@gmail.com	62a2b4486aa281c73a20187a79f8a972bea1061b39794d42f39cd516406ba1a0	4	[1]	4	2026-10-09 09:50:00.151542+00	2026-10-11 09:50:00.14956+00	2026-10-09 09:50:28.242534+00	\N
\.


--
-- Data for Name: staff_members; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.staff_members (user_id, role_id, active, created_at) FROM stdin;
3	4	t	2026-10-09 09:48:57.049546+00
5	7	t	2026-10-09 09:50:28.24193+00
\.


--
-- Data for Name: staff_roles; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.staff_roles (id, code, name, permissions, is_builtin, active, created_at) FROM stdin;
1	manager	Manager	["dashboard.read", "orders.read", "orders.manage", "orders.fulfill", "catalog.read", "catalog.manage", "branches.read", "inventory.read", "inventory.adjust", "inventory.transfer", "customers.read", "customers.manage", "loyalty.read", "loyalty.manage", "returns.read", "returns.manage", "reviews.read", "reviews.manage", "support.read", "support.manage", "content.read", "content.manage", "media.read", "media.manage", "promotions.read", "memberships.read", "memberships.manage", "notifications.read", "notifications.manage", "analytics.read", "authenticity.read", "authenticity.manage", "settings.read"]	t	t	2026-10-09 07:56:24.595633+00
2	inventory	Inventory	["catalog.read", "branches.read", "inventory.read", "inventory.adjust", "inventory.transfer"]	t	t	2026-10-09 07:56:24.595639+00
3	fulfillment	Fulfillment	["orders.read", "orders.manage", "orders.fulfill", "branches.read", "inventory.read", "returns.read", "returns.manage"]	t	t	2026-10-09 07:56:24.59564+00
4	customer_care	Customer Care	["orders.read", "customers.read", "loyalty.read", "returns.read", "returns.manage", "reviews.read", "reviews.manage", "support.read", "support.manage"]	t	t	2026-10-09 07:56:24.59564+00
5	merchandising	Merchandising	["catalog.read", "catalog.manage", "branches.read", "inventory.read", "inventory.adjust", "content.read", "content.manage", "media.read", "media.manage", "promotions.read", "promotions.manage", "analytics.read"]	t	t	2026-10-09 07:56:24.595641+00
6	cashier	Cashier	["branches.read", "pos.read", "pos.sell"]	t	t	2026-10-09 10:30:30.167613+00
7	customer-care-cashier	Customer Care + Cashier	["branches.read", "customers.read", "loyalty.read", "orders.read", "pos.read", "pos.sell", "returns.manage", "returns.read", "reviews.manage", "reviews.read", "support.manage", "support.read"]	f	t	2026-10-09 11:05:34.222911+00
\.


--
-- Data for Name: stock_alerts; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.stock_alerts (id, variant_id, email, user_id, created_at, notified_at) FROM stdin;
\.


--
-- Data for Name: stores; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.stores (id, slug, city, name, address, hours, phone, lat, lng, directions_url, bg_hex, text_hex, accent_hex, image_url, blurhash, tone, shape, sort, active, starts_at, ends_at, updated_at) FROM stdin;
1	new-york-mercer	NEW YORK	Kali Mercer	44 Mercer Street, SoHo	Mon-Sat 10-7 · Sun 11-6	\N	40.7222	-74.0021	\N	#f1b7c4	#171214	#e53255	\N	\N	\N	\N	0	t	\N	\N	2026-10-08 07:40:35.331999+00
2	london-redchurch	LONDON	Kali Redchurch	18 Redchurch Street, Shoreditch	Mon-Sat 10-7 · Sun 12-6	\N	51.524	-0.0733	\N	#e53255	#ffffff	#e53255	\N	\N	\N	\N	1	t	\N	\N	2026-10-08 07:40:35.332002+00
3	lahore-gulberg	LAHORE	Kali Gulberg	27 MM Alam Road, Gulberg III	Daily 11-9	\N	31.5175	74.3436	\N	#41152f	#ffffff	#e53255	\N	\N	\N	\N	2	t	\N	\N	2026-10-08 07:40:35.332003+00
4	dubai-difc	DUBAI	Kali at The Edit	Gate Avenue, DIFC	Daily 10-10	\N	25.211	55.279	\N	#c98d73	#171214	#e53255	\N	\N	\N	\N	3	t	\N	\N	2026-10-08 07:40:35.332003+00
\.


--
-- Data for Name: user_notifications; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.user_notifications (id, user_id, kind, title, body, route, image_url, source, created_at, read_at, pushed_at, recipients) FROM stdin;
1	2	welcome	Welcome to Kali, Shoaib	Your Kali Circle membership is active: earn points on every order.	/account/loyalty	\N	auto	2026-10-08 11:12:48.488033+00	\N	\N	0
2	3	welcome	Welcome to Kali, Shoaib	Your Kali Circle membership is active: earn points on every order.	/account/loyalty	\N	auto	2026-10-08 14:05:28.31819+00	2026-10-08 14:05:37.359384+00	2026-10-09 03:54:06.509814+00	0
3	\N	announcement	50% off	50% off	\N	https://kalicosmetic.com/media/2026/10/096e9c8b2e02d4da91e4213282d9a65c.png	admin	2026-10-09 07:50:43.198774+00	\N	2026-10-09 07:50:43.543455+00	1
5	3	staff_invite	You're invited to the Kali team	Open this invitation within 48 hours. If it has expired, ask the owner for a new link.	https://kalicosmetic.com/staff/accept?invite=2	\N	staff-invite	2026-10-09 09:26:24.219276+00	\N	\N	0
6	3	staff_invite	You're invited to the Kali team	Open this invitation within 48 hours. If it has expired, ask the owner for a new link.	https://kalicosmetic.com/staff/accept?invite=3	\N	staff-invite	2026-10-09 09:27:46.514696+00	\N	\N	0
7	3	staff_invite	You're invited to the Kali team	Open this invitation within 48 hours. If it has expired, ask the owner for a new link.	https://kalicosmetic.com/staff/accept?invite=4	\N	staff-invite	2026-10-09 09:35:54.612192+00	\N	\N	0
9	3	offers	Your bag is waiting	Still thinking it over? Your picks are saved.	/cart	\N	auto	2026-10-09 09:59:00.703612+00	\N	\N	0
8	5	staff_invite	You're invited to the Kali team	Open this invitation within 48 hours. If it has expired, ask the owner for a new link.	https://kalicosmetic.com/staff/accept?invite=5	\N	staff-invite	2026-10-09 09:50:00.153382+00	2026-10-09 11:07:23.909051+00	\N	0
4	5	welcome	Welcome to Kali, Lorio	Your Kali Circle membership is active: earn points on every order.	/account/loyalty	\N	auto	2026-10-09 09:02:59.87082+00	2026-10-09 09:03:13.889651+00	2026-10-09 11:23:04.097511+00	0
\.


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.users (id, name, email, password_hash, google_sub, is_active, is_admin, created_at, beauty_profile, referral_code, referred_by_id, notification_prefs) FROM stdin;
1	Kali Administrator	admin@apexionai.art	pbkdf2_sha256$4hK5RjtJO-vMhbcM9wCugg==$Br5JLEkbXJ1Dweq9Q10iv-IxyzeOC896cfUXLmGtrLY=	\N	t	t	2026-10-08 07:40:35.371179+00	\N	\N	\N	\N
2	Shoaib Anwar	shoaib@northrays.com	pbkdf2_sha256$_E2yY3eE-UZvsr8FVbc0YA==$FChPo57xChQoCWSQB2kZm6VF055XcKvDdCq0cIYk7lc=	111273817253943301257	t	f	2026-10-08 11:12:48.481029+00	\N	FXGXZ73J	\N	\N
3	Shoaib Anwar	jamshoaibanwar0033@gmail.com	pbkdf2_sha256$_vgvMHrBtawCzSk8iI_QBg==$RvPYnScdFStaBAc1eIlLaTE0uJeLsyBNXzp83sIcrbo=	106676262438908414666	t	f	2026-10-08 14:05:28.314527+00	\N	ZTD6VGD7	\N	\N
4	Kali Administrator	admin@kalicosmetic.com	pbkdf2_sha256$ssc7aSAqW6fvX5l2nFyJ3A==$ftOiXOnjJDu2NVyMjw2XIBWKjp8UMgDvW-U6-ZvCKYo=	\N	t	t	2026-10-09 07:00:55.488805+00	\N	\N	\N	\N
5	Lorio Bell	loriobell1@gmail.com	pbkdf2_sha256$NLEHHUCYTVgaA_mskqLUsg==$2DJYJD8fgG8knm1mcHbHlidaHAl5oCK7_f7PgjZUxjg=	108092145153702578635	t	f	2026-10-09 09:02:59.864336+00	\N	8C44BBYR	\N	\N
\.


--
-- Data for Name: webhook_events; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.webhook_events (id, provider, event_id, created_at) FROM stdin;
\.


--
-- Data for Name: whatsapp_contacts; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.whatsapp_contacts (id, wa_id, name, user_id, opted_out, needs_human, last_inbound_at, created_at) FROM stdin;
\.


--
-- Data for Name: whatsapp_messages; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.whatsapp_messages (id, wa_id, direction, kind, body, provider_id, status, error, order_number, products, created_at) FROM stdin;
\.


--
-- Data for Name: wishlist_items; Type: TABLE DATA; Schema: public; Owner: kali
--

COPY public.wishlist_items (id, user_id, product_id) FROM stdin;
1	3	11
\.


--
-- Name: admin_actions_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.admin_actions_id_seq', 59, true);


--
-- Name: ai_tryons_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.ai_tryons_id_seq', 1, false);


--
-- Name: analytics_events_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.analytics_events_id_seq', 234, true);


--
-- Name: announcements_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.announcements_id_seq', 6, true);


--
-- Name: app_settings_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.app_settings_id_seq', 27, true);


--
-- Name: auth_batches_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.auth_batches_id_seq', 1, false);


--
-- Name: auth_codes_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.auth_codes_id_seq', 1, false);


--
-- Name: auth_scans_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.auth_scans_id_seq', 1, false);


--
-- Name: banners_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.banners_id_seq', 4, true);


--
-- Name: branches_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.branches_id_seq', 2, true);


--
-- Name: brands_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.brands_id_seq', 1, true);


--
-- Name: cart_adjustments_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.cart_adjustments_id_seq', 1, false);


--
-- Name: cart_items_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.cart_items_id_seq', 2, true);


--
-- Name: cart_meta_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.cart_meta_id_seq', 2, true);


--
-- Name: categories_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.categories_id_seq', 6, true);


--
-- Name: contact_messages_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.contact_messages_id_seq', 1, false);


--
-- Name: content_pages_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.content_pages_id_seq', 17, true);


--
-- Name: device_tokens_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.device_tokens_id_seq', 5, true);


--
-- Name: discount_codes_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.discount_codes_id_seq', 1, false);


--
-- Name: discount_redemptions_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.discount_redemptions_id_seq', 1, false);


--
-- Name: faq_entries_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.faq_entries_id_seq', 6, true);


--
-- Name: gift_card_transactions_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.gift_card_transactions_id_seq', 1, true);


--
-- Name: gift_cards_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.gift_cards_id_seq', 1, true);


--
-- Name: inventory_levels_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.inventory_levels_id_seq', 278, true);


--
-- Name: inventory_movements_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.inventory_movements_id_seq', 140, true);


--
-- Name: journal_articles_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.journal_articles_id_seq', 4, true);


--
-- Name: media_assets_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.media_assets_id_seq', 1, true);


--
-- Name: memberships_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.memberships_id_seq', 1, false);


--
-- Name: newsletter_subscribers_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.newsletter_subscribers_id_seq', 1, false);


--
-- Name: notification_reads_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.notification_reads_id_seq', 1, true);


--
-- Name: offers_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.offers_id_seq', 3, true);


--
-- Name: order_items_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.order_items_id_seq', 1, false);


--
-- Name: orders_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.orders_id_seq', 1, false);


--
-- Name: password_resets_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.password_resets_id_seq', 1, false);


--
-- Name: points_transactions_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.points_transactions_id_seq', 3, true);


--
-- Name: pos_sale_items_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.pos_sale_items_id_seq', 2, true);


--
-- Name: pos_sales_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.pos_sales_id_seq', 2, true);


--
-- Name: pos_scanner_events_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.pos_scanner_events_id_seq', 4, true);


--
-- Name: product_images_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.product_images_id_seq', 1, false);


--
-- Name: product_variants_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.product_variants_id_seq', 139, true);


--
-- Name: products_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.products_id_seq', 52, true);


--
-- Name: referrals_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.referrals_id_seq', 1, false);


--
-- Name: return_items_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.return_items_id_seq', 1, false);


--
-- Name: return_requests_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.return_requests_id_seq', 1, false);


--
-- Name: review_photos_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.review_photos_id_seq', 1, false);


--
-- Name: review_votes_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.review_votes_id_seq', 1, false);


--
-- Name: reviews_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.reviews_id_seq', 1, false);


--
-- Name: ritual_reminders_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.ritual_reminders_id_seq', 1, false);


--
-- Name: saved_addresses_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.saved_addresses_id_seq', 1, false);


--
-- Name: skin_checks_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.skin_checks_id_seq', 1, false);


--
-- Name: staff_invitations_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.staff_invitations_id_seq', 5, true);


--
-- Name: staff_roles_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.staff_roles_id_seq', 7, true);


--
-- Name: stock_alerts_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.stock_alerts_id_seq', 1, false);


--
-- Name: stores_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.stores_id_seq', 4, true);


--
-- Name: user_notifications_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.user_notifications_id_seq', 9, true);


--
-- Name: users_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.users_id_seq', 5, true);


--
-- Name: webhook_events_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.webhook_events_id_seq', 1, false);


--
-- Name: whatsapp_contacts_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.whatsapp_contacts_id_seq', 1, false);


--
-- Name: whatsapp_messages_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.whatsapp_messages_id_seq', 1, false);


--
-- Name: wishlist_items_id_seq; Type: SEQUENCE SET; Schema: public; Owner: kali
--

SELECT pg_catalog.setval('public.wishlist_items_id_seq', 1, true);


--
-- Name: admin_actions admin_actions_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.admin_actions
    ADD CONSTRAINT admin_actions_pkey PRIMARY KEY (id);


--
-- Name: ai_tryons ai_tryons_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.ai_tryons
    ADD CONSTRAINT ai_tryons_pkey PRIMARY KEY (id);


--
-- Name: alembic_version alembic_version_pkc; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.alembic_version
    ADD CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num);


--
-- Name: analytics_events analytics_events_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.analytics_events
    ADD CONSTRAINT analytics_events_pkey PRIMARY KEY (id);


--
-- Name: announcements announcements_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.announcements
    ADD CONSTRAINT announcements_pkey PRIMARY KEY (id);


--
-- Name: app_settings app_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.app_settings
    ADD CONSTRAINT app_settings_pkey PRIMARY KEY (id);


--
-- Name: auth_batches auth_batches_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.auth_batches
    ADD CONSTRAINT auth_batches_pkey PRIMARY KEY (id);


--
-- Name: auth_codes auth_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.auth_codes
    ADD CONSTRAINT auth_codes_pkey PRIMARY KEY (id);


--
-- Name: auth_scans auth_scans_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.auth_scans
    ADD CONSTRAINT auth_scans_pkey PRIMARY KEY (id);


--
-- Name: banners banners_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.banners
    ADD CONSTRAINT banners_pkey PRIMARY KEY (id);


--
-- Name: branches branches_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.branches
    ADD CONSTRAINT branches_pkey PRIMARY KEY (id);


--
-- Name: brands brands_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.brands
    ADD CONSTRAINT brands_pkey PRIMARY KEY (id);


--
-- Name: cart_adjustments cart_adjustments_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.cart_adjustments
    ADD CONSTRAINT cart_adjustments_pkey PRIMARY KEY (id);


--
-- Name: cart_items cart_items_cart_key_product_id_shade_key; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_cart_key_product_id_shade_key UNIQUE (cart_key, product_id, shade);


--
-- Name: cart_items cart_items_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_pkey PRIMARY KEY (id);


--
-- Name: cart_meta cart_meta_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.cart_meta
    ADD CONSTRAINT cart_meta_pkey PRIMARY KEY (id);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: contact_messages contact_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.contact_messages
    ADD CONSTRAINT contact_messages_pkey PRIMARY KEY (id);


--
-- Name: content_pages content_pages_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.content_pages
    ADD CONSTRAINT content_pages_pkey PRIMARY KEY (id);


--
-- Name: device_tokens device_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.device_tokens
    ADD CONSTRAINT device_tokens_pkey PRIMARY KEY (id);


--
-- Name: discount_codes discount_codes_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.discount_codes
    ADD CONSTRAINT discount_codes_pkey PRIMARY KEY (id);


--
-- Name: discount_redemptions discount_redemptions_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.discount_redemptions
    ADD CONSTRAINT discount_redemptions_pkey PRIMARY KEY (id);


--
-- Name: faq_entries faq_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.faq_entries
    ADD CONSTRAINT faq_entries_pkey PRIMARY KEY (id);


--
-- Name: gift_card_transactions gift_card_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.gift_card_transactions
    ADD CONSTRAINT gift_card_transactions_pkey PRIMARY KEY (id);


--
-- Name: gift_cards gift_cards_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.gift_cards
    ADD CONSTRAINT gift_cards_pkey PRIMARY KEY (id);


--
-- Name: google_browser_sessions google_browser_sessions_handoff_hash_key; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.google_browser_sessions
    ADD CONSTRAINT google_browser_sessions_handoff_hash_key UNIQUE (handoff_hash);


--
-- Name: google_browser_sessions google_browser_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.google_browser_sessions
    ADD CONSTRAINT google_browser_sessions_pkey PRIMARY KEY (id);


--
-- Name: inventory_levels inventory_levels_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.inventory_levels
    ADD CONSTRAINT inventory_levels_pkey PRIMARY KEY (id);


--
-- Name: inventory_levels inventory_levels_variant_id_branch_id_key; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.inventory_levels
    ADD CONSTRAINT inventory_levels_variant_id_branch_id_key UNIQUE (variant_id, branch_id);


--
-- Name: inventory_movements inventory_movements_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_pkey PRIMARY KEY (id);


--
-- Name: journal_articles journal_articles_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.journal_articles
    ADD CONSTRAINT journal_articles_pkey PRIMARY KEY (id);


--
-- Name: media_assets media_assets_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.media_assets
    ADD CONSTRAINT media_assets_pkey PRIMARY KEY (id);


--
-- Name: memberships memberships_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_pkey PRIMARY KEY (id);


--
-- Name: newsletter_subscribers newsletter_subscribers_email_key; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.newsletter_subscribers
    ADD CONSTRAINT newsletter_subscribers_email_key UNIQUE (email);


--
-- Name: newsletter_subscribers newsletter_subscribers_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.newsletter_subscribers
    ADD CONSTRAINT newsletter_subscribers_pkey PRIMARY KEY (id);


--
-- Name: notification_reads notification_reads_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.notification_reads
    ADD CONSTRAINT notification_reads_pkey PRIMARY KEY (id);


--
-- Name: notification_reads notification_reads_user_id_notification_id_key; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.notification_reads
    ADD CONSTRAINT notification_reads_user_id_notification_id_key UNIQUE (user_id, notification_id);


--
-- Name: offers offers_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.offers
    ADD CONSTRAINT offers_pkey PRIMARY KEY (id);


--
-- Name: order_items order_items_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_pkey PRIMARY KEY (id);


--
-- Name: orders orders_payment_intent_id_key; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_payment_intent_id_key UNIQUE (payment_intent_id);


--
-- Name: orders orders_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);


--
-- Name: password_resets password_resets_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.password_resets
    ADD CONSTRAINT password_resets_pkey PRIMARY KEY (id);


--
-- Name: points_transactions points_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.points_transactions
    ADD CONSTRAINT points_transactions_pkey PRIMARY KEY (id);


--
-- Name: pos_sale_items pos_sale_items_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_sale_items
    ADD CONSTRAINT pos_sale_items_pkey PRIMARY KEY (id);


--
-- Name: pos_sales pos_sales_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_sales
    ADD CONSTRAINT pos_sales_pkey PRIMARY KEY (id);


--
-- Name: pos_scanner_events pos_scanner_events_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_scanner_events
    ADD CONSTRAINT pos_scanner_events_pkey PRIMARY KEY (id);


--
-- Name: pos_scanner_events pos_scanner_events_session_id_event_key_key; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_scanner_events
    ADD CONSTRAINT pos_scanner_events_session_id_event_key_key UNIQUE (session_id, event_key);


--
-- Name: pos_scanner_sessions pos_scanner_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_scanner_sessions
    ADD CONSTRAINT pos_scanner_sessions_pkey PRIMARY KEY (id);


--
-- Name: product_images product_images_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_pkey PRIMARY KEY (id);


--
-- Name: product_variants product_variants_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.product_variants
    ADD CONSTRAINT product_variants_pkey PRIMARY KEY (id);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: referrals referrals_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.referrals
    ADD CONSTRAINT referrals_pkey PRIMARY KEY (id);


--
-- Name: referrals referrals_referee_id_key; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.referrals
    ADD CONSTRAINT referrals_referee_id_key UNIQUE (referee_id);


--
-- Name: return_items return_items_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.return_items
    ADD CONSTRAINT return_items_pkey PRIMARY KEY (id);


--
-- Name: return_requests return_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT return_requests_pkey PRIMARY KEY (id);


--
-- Name: review_photos review_photos_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.review_photos
    ADD CONSTRAINT review_photos_pkey PRIMARY KEY (id);


--
-- Name: review_votes review_votes_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.review_votes
    ADD CONSTRAINT review_votes_pkey PRIMARY KEY (id);


--
-- Name: review_votes review_votes_review_id_voter_key_key; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.review_votes
    ADD CONSTRAINT review_votes_review_id_voter_key_key UNIQUE (review_id, voter_key);


--
-- Name: reviews reviews_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_pkey PRIMARY KEY (id);


--
-- Name: reviews reviews_product_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_product_id_user_id_key UNIQUE (product_id, user_id);


--
-- Name: ritual_reminders ritual_reminders_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.ritual_reminders
    ADD CONSTRAINT ritual_reminders_pkey PRIMARY KEY (id);


--
-- Name: saved_addresses saved_addresses_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.saved_addresses
    ADD CONSTRAINT saved_addresses_pkey PRIMARY KEY (id);


--
-- Name: skin_checks skin_checks_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.skin_checks
    ADD CONSTRAINT skin_checks_pkey PRIMARY KEY (id);


--
-- Name: staff_branches staff_branches_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.staff_branches
    ADD CONSTRAINT staff_branches_pkey PRIMARY KEY (user_id, branch_id);


--
-- Name: staff_invitations staff_invitations_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.staff_invitations
    ADD CONSTRAINT staff_invitations_pkey PRIMARY KEY (id);


--
-- Name: staff_members staff_members_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.staff_members
    ADD CONSTRAINT staff_members_pkey PRIMARY KEY (user_id);


--
-- Name: staff_roles staff_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.staff_roles
    ADD CONSTRAINT staff_roles_pkey PRIMARY KEY (id);


--
-- Name: stock_alerts stock_alerts_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.stock_alerts
    ADD CONSTRAINT stock_alerts_pkey PRIMARY KEY (id);


--
-- Name: stores stores_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.stores
    ADD CONSTRAINT stores_pkey PRIMARY KEY (id);


--
-- Name: user_notifications user_notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.user_notifications
    ADD CONSTRAINT user_notifications_pkey PRIMARY KEY (id);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: webhook_events webhook_events_event_id_key; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.webhook_events
    ADD CONSTRAINT webhook_events_event_id_key UNIQUE (event_id);


--
-- Name: webhook_events webhook_events_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.webhook_events
    ADD CONSTRAINT webhook_events_pkey PRIMARY KEY (id);


--
-- Name: whatsapp_contacts whatsapp_contacts_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.whatsapp_contacts
    ADD CONSTRAINT whatsapp_contacts_pkey PRIMARY KEY (id);


--
-- Name: whatsapp_messages whatsapp_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.whatsapp_messages
    ADD CONSTRAINT whatsapp_messages_pkey PRIMARY KEY (id);


--
-- Name: whatsapp_messages whatsapp_messages_provider_id_key; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.whatsapp_messages
    ADD CONSTRAINT whatsapp_messages_provider_id_key UNIQUE (provider_id);


--
-- Name: wishlist_items wishlist_items_pkey; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.wishlist_items
    ADD CONSTRAINT wishlist_items_pkey PRIMARY KEY (id);


--
-- Name: wishlist_items wishlist_items_user_id_product_id_key; Type: CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.wishlist_items
    ADD CONSTRAINT wishlist_items_user_id_product_id_key UNIQUE (user_id, product_id);


--
-- Name: ix_admin_actions_created_at; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_admin_actions_created_at ON public.admin_actions USING btree (created_at);


--
-- Name: ix_admin_actions_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_admin_actions_user_id ON public.admin_actions USING btree (user_id);


--
-- Name: ix_ai_tryons_created_at; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_ai_tryons_created_at ON public.ai_tryons USING btree (created_at);


--
-- Name: ix_ai_tryons_product_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_ai_tryons_product_id ON public.ai_tryons USING btree (product_id);


--
-- Name: ix_ai_tryons_status; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_ai_tryons_status ON public.ai_tryons USING btree (status);


--
-- Name: ix_ai_tryons_token; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_ai_tryons_token ON public.ai_tryons USING btree (token);


--
-- Name: ix_ai_tryons_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_ai_tryons_user_id ON public.ai_tryons USING btree (user_id);


--
-- Name: ix_ai_tryons_visitor; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_ai_tryons_visitor ON public.ai_tryons USING btree (visitor);


--
-- Name: ix_analytics_events_anonymous_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_analytics_events_anonymous_id ON public.analytics_events USING btree (anonymous_id);


--
-- Name: ix_analytics_events_created_at; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_analytics_events_created_at ON public.analytics_events USING btree (created_at);


--
-- Name: ix_analytics_events_name; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_analytics_events_name ON public.analytics_events USING btree (name);


--
-- Name: ix_analytics_events_product_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_analytics_events_product_id ON public.analytics_events USING btree (product_id);


--
-- Name: ix_analytics_events_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_analytics_events_user_id ON public.analytics_events USING btree (user_id);


--
-- Name: ix_announcements_active; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_announcements_active ON public.announcements USING btree (active);


--
-- Name: ix_announcements_placement; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_announcements_placement ON public.announcements USING btree (placement);


--
-- Name: ix_announcements_slug; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_announcements_slug ON public.announcements USING btree (slug);


--
-- Name: ix_announcements_sort; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_announcements_sort ON public.announcements USING btree (sort);


--
-- Name: ix_app_settings_group; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_app_settings_group ON public.app_settings USING btree ("group");


--
-- Name: ix_app_settings_key; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_app_settings_key ON public.app_settings USING btree (key);


--
-- Name: ix_auth_batches_product_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_auth_batches_product_id ON public.auth_batches USING btree (product_id);


--
-- Name: ix_auth_codes_batch_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_auth_codes_batch_id ON public.auth_codes USING btree (batch_id);


--
-- Name: ix_auth_codes_code; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_auth_codes_code ON public.auth_codes USING btree (code);


--
-- Name: ix_auth_codes_registered_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_auth_codes_registered_user_id ON public.auth_codes USING btree (registered_user_id);


--
-- Name: ix_auth_scans_code_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_auth_scans_code_id ON public.auth_scans USING btree (code_id);


--
-- Name: ix_auth_scans_created_at; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_auth_scans_created_at ON public.auth_scans USING btree (created_at);


--
-- Name: ix_auth_scans_result; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_auth_scans_result ON public.auth_scans USING btree (result);


--
-- Name: ix_banners_active; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_banners_active ON public.banners USING btree (active);


--
-- Name: ix_banners_placement; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_banners_placement ON public.banners USING btree (placement);


--
-- Name: ix_banners_slug; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_banners_slug ON public.banners USING btree (slug);


--
-- Name: ix_banners_sort; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_banners_sort ON public.banners USING btree (sort);


--
-- Name: ix_branches_code; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_branches_code ON public.branches USING btree (code);


--
-- Name: ix_brands_active; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_brands_active ON public.brands USING btree (active);


--
-- Name: ix_brands_is_own; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_brands_is_own ON public.brands USING btree (is_own);


--
-- Name: ix_brands_slug; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_brands_slug ON public.brands USING btree (slug);


--
-- Name: ix_brands_sort; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_brands_sort ON public.brands USING btree (sort);


--
-- Name: ix_cart_adjustments_cart_key; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_cart_adjustments_cart_key ON public.cart_adjustments USING btree (cart_key);


--
-- Name: ix_cart_items_cart_key; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_cart_items_cart_key ON public.cart_items USING btree (cart_key);


--
-- Name: ix_cart_meta_cart_key; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_cart_meta_cart_key ON public.cart_meta USING btree (cart_key);


--
-- Name: ix_cart_meta_restore_token; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_cart_meta_restore_token ON public.cart_meta USING btree (restore_token);


--
-- Name: ix_cart_meta_updated_at; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_cart_meta_updated_at ON public.cart_meta USING btree (updated_at);


--
-- Name: ix_categories_active; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_categories_active ON public.categories USING btree (active);


--
-- Name: ix_categories_slug; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_categories_slug ON public.categories USING btree (slug);


--
-- Name: ix_categories_sort; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_categories_sort ON public.categories USING btree (sort);


--
-- Name: ix_contact_messages_email; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_contact_messages_email ON public.contact_messages USING btree (email);


--
-- Name: ix_content_pages_active; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_content_pages_active ON public.content_pages USING btree (active);


--
-- Name: ix_content_pages_slug; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_content_pages_slug ON public.content_pages USING btree (slug);


--
-- Name: ix_content_pages_sort; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_content_pages_sort ON public.content_pages USING btree (sort);


--
-- Name: ix_device_tokens_token; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_device_tokens_token ON public.device_tokens USING btree (token);


--
-- Name: ix_device_tokens_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_device_tokens_user_id ON public.device_tokens USING btree (user_id);


--
-- Name: ix_discount_codes_code; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_discount_codes_code ON public.discount_codes USING btree (code);


--
-- Name: ix_discount_codes_owner_email; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_discount_codes_owner_email ON public.discount_codes USING btree (owner_email);


--
-- Name: ix_discount_codes_source_order_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_discount_codes_source_order_id ON public.discount_codes USING btree (source_order_id);


--
-- Name: ix_discount_redemptions_discount_code_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_discount_redemptions_discount_code_id ON public.discount_redemptions USING btree (discount_code_id);


--
-- Name: ix_discount_redemptions_email; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_discount_redemptions_email ON public.discount_redemptions USING btree (email);


--
-- Name: ix_faq_entries_active; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_faq_entries_active ON public.faq_entries USING btree (active);


--
-- Name: ix_faq_entries_slug; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_faq_entries_slug ON public.faq_entries USING btree (slug);


--
-- Name: ix_faq_entries_sort; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_faq_entries_sort ON public.faq_entries USING btree (sort);


--
-- Name: ix_faq_entries_topic; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_faq_entries_topic ON public.faq_entries USING btree (topic);


--
-- Name: ix_gift_card_transactions_gift_card_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_gift_card_transactions_gift_card_id ON public.gift_card_transactions USING btree (gift_card_id);


--
-- Name: ix_gift_cards_code; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_gift_cards_code ON public.gift_cards USING btree (code);


--
-- Name: ix_gift_cards_order_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_gift_cards_order_id ON public.gift_cards USING btree (order_id);


--
-- Name: ix_google_browser_sessions_expires_at; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_google_browser_sessions_expires_at ON public.google_browser_sessions USING btree (expires_at);


--
-- Name: ix_inventory_levels_branch_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_inventory_levels_branch_id ON public.inventory_levels USING btree (branch_id);


--
-- Name: ix_inventory_levels_variant_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_inventory_levels_variant_id ON public.inventory_levels USING btree (variant_id);


--
-- Name: ix_inventory_movements_branch_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_inventory_movements_branch_id ON public.inventory_movements USING btree (branch_id);


--
-- Name: ix_inventory_movements_variant_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_inventory_movements_variant_id ON public.inventory_movements USING btree (variant_id);


--
-- Name: ix_journal_articles_active; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_journal_articles_active ON public.journal_articles USING btree (active);


--
-- Name: ix_journal_articles_slug; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_journal_articles_slug ON public.journal_articles USING btree (slug);


--
-- Name: ix_journal_articles_sort; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_journal_articles_sort ON public.journal_articles USING btree (sort);


--
-- Name: ix_memberships_order_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_memberships_order_id ON public.memberships USING btree (order_id);


--
-- Name: ix_memberships_status; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_memberships_status ON public.memberships USING btree (status);


--
-- Name: ix_memberships_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_memberships_user_id ON public.memberships USING btree (user_id);


--
-- Name: ix_notification_reads_notification_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_notification_reads_notification_id ON public.notification_reads USING btree (notification_id);


--
-- Name: ix_notification_reads_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_notification_reads_user_id ON public.notification_reads USING btree (user_id);


--
-- Name: ix_offers_active; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_offers_active ON public.offers USING btree (active);


--
-- Name: ix_offers_slug; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_offers_slug ON public.offers USING btree (slug);


--
-- Name: ix_offers_sort; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_offers_sort ON public.offers USING btree (sort);


--
-- Name: ix_orders_number; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_orders_number ON public.orders USING btree (number);


--
-- Name: ix_password_resets_token_hash; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_password_resets_token_hash ON public.password_resets USING btree (token_hash);


--
-- Name: ix_password_resets_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_password_resets_user_id ON public.password_resets USING btree (user_id);


--
-- Name: ix_points_transactions_order_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_points_transactions_order_id ON public.points_transactions USING btree (order_id);


--
-- Name: ix_points_transactions_status; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_points_transactions_status ON public.points_transactions USING btree (status);


--
-- Name: ix_points_transactions_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_points_transactions_user_id ON public.points_transactions USING btree (user_id);


--
-- Name: ix_pos_sale_items_sale_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_pos_sale_items_sale_id ON public.pos_sale_items USING btree (sale_id);


--
-- Name: ix_pos_sales_branch_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_pos_sales_branch_id ON public.pos_sales USING btree (branch_id);


--
-- Name: ix_pos_sales_number; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_pos_sales_number ON public.pos_sales USING btree (number);


--
-- Name: ix_pos_sales_request_key; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_pos_sales_request_key ON public.pos_sales USING btree (request_key);


--
-- Name: ix_pos_scanner_events_session_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_pos_scanner_events_session_id ON public.pos_scanner_events USING btree (session_id);


--
-- Name: ix_pos_scanner_sessions_branch_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_pos_scanner_sessions_branch_id ON public.pos_scanner_sessions USING btree (branch_id);


--
-- Name: ix_pos_scanner_sessions_code_hash; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_pos_scanner_sessions_code_hash ON public.pos_scanner_sessions USING btree (code_hash);


--
-- Name: ix_pos_scanner_sessions_owner_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_pos_scanner_sessions_owner_id ON public.pos_scanner_sessions USING btree (owner_id);


--
-- Name: ix_product_images_product_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_product_images_product_id ON public.product_images USING btree (product_id);


--
-- Name: ix_product_variants_barcode; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_product_variants_barcode ON public.product_variants USING btree (barcode);


--
-- Name: ix_product_variants_product_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_product_variants_product_id ON public.product_variants USING btree (product_id);


--
-- Name: ix_product_variants_sku; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_product_variants_sku ON public.product_variants USING btree (sku);


--
-- Name: ix_products_active; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_products_active ON public.products USING btree (active);


--
-- Name: ix_products_brand_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_products_brand_id ON public.products USING btree (brand_id);


--
-- Name: ix_products_category; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_products_category ON public.products USING btree (category);


--
-- Name: ix_products_finish; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_products_finish ON public.products USING btree (finish);


--
-- Name: ix_products_kind; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_products_kind ON public.products USING btree (kind);


--
-- Name: ix_products_mini_of_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_products_mini_of_id ON public.products USING btree (mini_of_id);


--
-- Name: ix_products_slug; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_products_slug ON public.products USING btree (slug);


--
-- Name: ix_products_sort; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_products_sort ON public.products USING btree (sort);


--
-- Name: ix_products_wear_type; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_products_wear_type ON public.products USING btree (wear_type);


--
-- Name: ix_referrals_referrer_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_referrals_referrer_id ON public.referrals USING btree (referrer_id);


--
-- Name: ix_return_items_return_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_return_items_return_id ON public.return_items USING btree (return_id);


--
-- Name: ix_return_requests_email; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_return_requests_email ON public.return_requests USING btree (email);


--
-- Name: ix_return_requests_number; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_return_requests_number ON public.return_requests USING btree (number);


--
-- Name: ix_return_requests_order_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_return_requests_order_id ON public.return_requests USING btree (order_id);


--
-- Name: ix_return_requests_status; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_return_requests_status ON public.return_requests USING btree (status);


--
-- Name: ix_return_requests_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_return_requests_user_id ON public.return_requests USING btree (user_id);


--
-- Name: ix_review_photos_review_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_review_photos_review_id ON public.review_photos USING btree (review_id);


--
-- Name: ix_review_votes_review_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_review_votes_review_id ON public.review_votes USING btree (review_id);


--
-- Name: ix_reviews_created_at; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_reviews_created_at ON public.reviews USING btree (created_at);


--
-- Name: ix_reviews_product_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_reviews_product_id ON public.reviews USING btree (product_id);


--
-- Name: ix_reviews_status; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_reviews_status ON public.reviews USING btree (status);


--
-- Name: ix_reviews_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_reviews_user_id ON public.reviews USING btree (user_id);


--
-- Name: ix_ritual_reminders_due_at; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_ritual_reminders_due_at ON public.ritual_reminders USING btree (due_at);


--
-- Name: ix_ritual_reminders_status; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_ritual_reminders_status ON public.ritual_reminders USING btree (status);


--
-- Name: ix_ritual_reminders_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_ritual_reminders_user_id ON public.ritual_reminders USING btree (user_id);


--
-- Name: ix_saved_addresses_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_saved_addresses_user_id ON public.saved_addresses USING btree (user_id);


--
-- Name: ix_skin_checks_created_at; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_skin_checks_created_at ON public.skin_checks USING btree (created_at);


--
-- Name: ix_skin_checks_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_skin_checks_user_id ON public.skin_checks USING btree (user_id);


--
-- Name: ix_staff_invitations_email; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_staff_invitations_email ON public.staff_invitations USING btree (email);


--
-- Name: ix_staff_invitations_token_hash; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_staff_invitations_token_hash ON public.staff_invitations USING btree (token_hash);


--
-- Name: ix_staff_members_role_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_staff_members_role_id ON public.staff_members USING btree (role_id);


--
-- Name: ix_staff_roles_code; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_staff_roles_code ON public.staff_roles USING btree (code);


--
-- Name: ix_stock_alerts_email; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_stock_alerts_email ON public.stock_alerts USING btree (email);


--
-- Name: ix_stock_alerts_notified_at; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_stock_alerts_notified_at ON public.stock_alerts USING btree (notified_at);


--
-- Name: ix_stock_alerts_variant_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_stock_alerts_variant_id ON public.stock_alerts USING btree (variant_id);


--
-- Name: ix_stores_active; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_stores_active ON public.stores USING btree (active);


--
-- Name: ix_stores_slug; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_stores_slug ON public.stores USING btree (slug);


--
-- Name: ix_stores_sort; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_stores_sort ON public.stores USING btree (sort);


--
-- Name: ix_user_notifications_created_at; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_user_notifications_created_at ON public.user_notifications USING btree (created_at);


--
-- Name: ix_user_notifications_kind; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_user_notifications_kind ON public.user_notifications USING btree (kind);


--
-- Name: ix_user_notifications_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_user_notifications_user_id ON public.user_notifications USING btree (user_id);


--
-- Name: ix_users_email; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_users_email ON public.users USING btree (email);


--
-- Name: ix_users_google_sub; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_users_google_sub ON public.users USING btree (google_sub);


--
-- Name: ix_users_referral_code; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_users_referral_code ON public.users USING btree (referral_code);


--
-- Name: ix_whatsapp_contacts_needs_human; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_whatsapp_contacts_needs_human ON public.whatsapp_contacts USING btree (needs_human);


--
-- Name: ix_whatsapp_contacts_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_whatsapp_contacts_user_id ON public.whatsapp_contacts USING btree (user_id);


--
-- Name: ix_whatsapp_contacts_wa_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE UNIQUE INDEX ix_whatsapp_contacts_wa_id ON public.whatsapp_contacts USING btree (wa_id);


--
-- Name: ix_whatsapp_messages_created_at; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_whatsapp_messages_created_at ON public.whatsapp_messages USING btree (created_at);


--
-- Name: ix_whatsapp_messages_wa_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_whatsapp_messages_wa_id ON public.whatsapp_messages USING btree (wa_id);


--
-- Name: ix_wishlist_items_user_id; Type: INDEX; Schema: public; Owner: kali
--

CREATE INDEX ix_wishlist_items_user_id ON public.wishlist_items USING btree (user_id);


--
-- Name: admin_actions admin_actions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.admin_actions
    ADD CONSTRAINT admin_actions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: ai_tryons ai_tryons_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.ai_tryons
    ADD CONSTRAINT ai_tryons_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: ai_tryons ai_tryons_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.ai_tryons
    ADD CONSTRAINT ai_tryons_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: ai_tryons ai_tryons_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.ai_tryons
    ADD CONSTRAINT ai_tryons_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id);


--
-- Name: analytics_events analytics_events_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.analytics_events
    ADD CONSTRAINT analytics_events_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: auth_batches auth_batches_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.auth_batches
    ADD CONSTRAINT auth_batches_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: auth_batches auth_batches_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.auth_batches
    ADD CONSTRAINT auth_batches_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: auth_batches auth_batches_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.auth_batches
    ADD CONSTRAINT auth_batches_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id);


--
-- Name: auth_codes auth_codes_batch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.auth_codes
    ADD CONSTRAINT auth_codes_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.auth_batches(id);


--
-- Name: auth_codes auth_codes_registered_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.auth_codes
    ADD CONSTRAINT auth_codes_registered_user_id_fkey FOREIGN KEY (registered_user_id) REFERENCES public.users(id);


--
-- Name: auth_scans auth_scans_code_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.auth_scans
    ADD CONSTRAINT auth_scans_code_id_fkey FOREIGN KEY (code_id) REFERENCES public.auth_codes(id);


--
-- Name: auth_scans auth_scans_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.auth_scans
    ADD CONSTRAINT auth_scans_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: cart_adjustments cart_adjustments_discount_code_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.cart_adjustments
    ADD CONSTRAINT cart_adjustments_discount_code_id_fkey FOREIGN KEY (discount_code_id) REFERENCES public.discount_codes(id);


--
-- Name: cart_adjustments cart_adjustments_gift_card_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.cart_adjustments
    ADD CONSTRAINT cart_adjustments_gift_card_id_fkey FOREIGN KEY (gift_card_id) REFERENCES public.gift_cards(id);


--
-- Name: cart_items cart_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: cart_items cart_items_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.cart_items
    ADD CONSTRAINT cart_items_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id);


--
-- Name: cart_meta cart_meta_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.cart_meta
    ADD CONSTRAINT cart_meta_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: device_tokens device_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.device_tokens
    ADD CONSTRAINT device_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: discount_codes discount_codes_source_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.discount_codes
    ADD CONSTRAINT discount_codes_source_order_id_fkey FOREIGN KEY (source_order_id) REFERENCES public.orders(id);


--
-- Name: discount_redemptions discount_redemptions_discount_code_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.discount_redemptions
    ADD CONSTRAINT discount_redemptions_discount_code_id_fkey FOREIGN KEY (discount_code_id) REFERENCES public.discount_codes(id);


--
-- Name: discount_redemptions discount_redemptions_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.discount_redemptions
    ADD CONSTRAINT discount_redemptions_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: gift_card_transactions gift_card_transactions_gift_card_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.gift_card_transactions
    ADD CONSTRAINT gift_card_transactions_gift_card_id_fkey FOREIGN KEY (gift_card_id) REFERENCES public.gift_cards(id);


--
-- Name: gift_card_transactions gift_card_transactions_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.gift_card_transactions
    ADD CONSTRAINT gift_card_transactions_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: gift_cards gift_cards_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.gift_cards
    ADD CONSTRAINT gift_cards_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: inventory_levels inventory_levels_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.inventory_levels
    ADD CONSTRAINT inventory_levels_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: inventory_levels inventory_levels_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.inventory_levels
    ADD CONSTRAINT inventory_levels_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id);


--
-- Name: inventory_movements inventory_movements_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: inventory_movements inventory_movements_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: inventory_movements inventory_movements_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.inventory_movements
    ADD CONSTRAINT inventory_movements_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id);


--
-- Name: media_assets media_assets_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.media_assets
    ADD CONSTRAINT media_assets_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id);


--
-- Name: memberships memberships_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: memberships memberships_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: notification_reads notification_reads_notification_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.notification_reads
    ADD CONSTRAINT notification_reads_notification_id_fkey FOREIGN KEY (notification_id) REFERENCES public.user_notifications(id);


--
-- Name: notification_reads notification_reads_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.notification_reads
    ADD CONSTRAINT notification_reads_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: order_items order_items_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: order_items order_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: order_items order_items_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.order_items
    ADD CONSTRAINT order_items_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id);


--
-- Name: orders orders_gift_card_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_gift_card_id_fkey FOREIGN KEY (gift_card_id) REFERENCES public.gift_cards(id);


--
-- Name: orders orders_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: password_resets password_resets_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.password_resets
    ADD CONSTRAINT password_resets_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: points_transactions points_transactions_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.points_transactions
    ADD CONSTRAINT points_transactions_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: points_transactions points_transactions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.points_transactions
    ADD CONSTRAINT points_transactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: pos_sale_items pos_sale_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_sale_items
    ADD CONSTRAINT pos_sale_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: pos_sale_items pos_sale_items_sale_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_sale_items
    ADD CONSTRAINT pos_sale_items_sale_id_fkey FOREIGN KEY (sale_id) REFERENCES public.pos_sales(id);


--
-- Name: pos_sale_items pos_sale_items_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_sale_items
    ADD CONSTRAINT pos_sale_items_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id);


--
-- Name: pos_sales pos_sales_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_sales
    ADD CONSTRAINT pos_sales_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: pos_sales pos_sales_cashier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_sales
    ADD CONSTRAINT pos_sales_cashier_id_fkey FOREIGN KEY (cashier_id) REFERENCES public.users(id);


--
-- Name: pos_scanner_events pos_scanner_events_scanner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_scanner_events
    ADD CONSTRAINT pos_scanner_events_scanner_id_fkey FOREIGN KEY (scanner_id) REFERENCES public.users(id);


--
-- Name: pos_scanner_events pos_scanner_events_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_scanner_events
    ADD CONSTRAINT pos_scanner_events_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.pos_scanner_sessions(id);


--
-- Name: pos_scanner_sessions pos_scanner_sessions_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_scanner_sessions
    ADD CONSTRAINT pos_scanner_sessions_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: pos_scanner_sessions pos_scanner_sessions_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_scanner_sessions
    ADD CONSTRAINT pos_scanner_sessions_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.users(id);


--
-- Name: pos_scanner_sessions pos_scanner_sessions_scanner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.pos_scanner_sessions
    ADD CONSTRAINT pos_scanner_sessions_scanner_id_fkey FOREIGN KEY (scanner_id) REFERENCES public.users(id);


--
-- Name: product_images product_images_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: product_variants product_variants_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.product_variants
    ADD CONSTRAINT product_variants_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: products products_brand_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES public.brands(id);


--
-- Name: products products_mini_of_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_mini_of_id_fkey FOREIGN KEY (mini_of_id) REFERENCES public.products(id);


--
-- Name: referrals referrals_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.referrals
    ADD CONSTRAINT referrals_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: referrals referrals_referee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.referrals
    ADD CONSTRAINT referrals_referee_id_fkey FOREIGN KEY (referee_id) REFERENCES public.users(id);


--
-- Name: referrals referrals_referrer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.referrals
    ADD CONSTRAINT referrals_referrer_id_fkey FOREIGN KEY (referrer_id) REFERENCES public.users(id);


--
-- Name: return_items return_items_order_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.return_items
    ADD CONSTRAINT return_items_order_item_id_fkey FOREIGN KEY (order_item_id) REFERENCES public.order_items(id);


--
-- Name: return_items return_items_return_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.return_items
    ADD CONSTRAINT return_items_return_id_fkey FOREIGN KEY (return_id) REFERENCES public.return_requests(id);


--
-- Name: return_requests return_requests_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT return_requests_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: return_requests return_requests_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.return_requests
    ADD CONSTRAINT return_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: review_photos review_photos_review_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.review_photos
    ADD CONSTRAINT review_photos_review_id_fkey FOREIGN KEY (review_id) REFERENCES public.reviews(id);


--
-- Name: review_votes review_votes_review_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.review_votes
    ADD CONSTRAINT review_votes_review_id_fkey FOREIGN KEY (review_id) REFERENCES public.reviews(id);


--
-- Name: reviews reviews_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: reviews reviews_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: ritual_reminders ritual_reminders_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.ritual_reminders
    ADD CONSTRAINT ritual_reminders_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id);


--
-- Name: ritual_reminders ritual_reminders_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.ritual_reminders
    ADD CONSTRAINT ritual_reminders_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: ritual_reminders ritual_reminders_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.ritual_reminders
    ADD CONSTRAINT ritual_reminders_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: ritual_reminders ritual_reminders_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.ritual_reminders
    ADD CONSTRAINT ritual_reminders_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id);


--
-- Name: saved_addresses saved_addresses_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.saved_addresses
    ADD CONSTRAINT saved_addresses_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: skin_checks skin_checks_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.skin_checks
    ADD CONSTRAINT skin_checks_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: staff_branches staff_branches_branch_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.staff_branches
    ADD CONSTRAINT staff_branches_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id);


--
-- Name: staff_branches staff_branches_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.staff_branches
    ADD CONSTRAINT staff_branches_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.staff_members(user_id);


--
-- Name: staff_invitations staff_invitations_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.staff_invitations
    ADD CONSTRAINT staff_invitations_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id);


--
-- Name: staff_invitations staff_invitations_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.staff_invitations
    ADD CONSTRAINT staff_invitations_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.staff_roles(id);


--
-- Name: staff_members staff_members_role_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.staff_members
    ADD CONSTRAINT staff_members_role_id_fkey FOREIGN KEY (role_id) REFERENCES public.staff_roles(id);


--
-- Name: staff_members staff_members_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.staff_members
    ADD CONSTRAINT staff_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: stock_alerts stock_alerts_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.stock_alerts
    ADD CONSTRAINT stock_alerts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: stock_alerts stock_alerts_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.stock_alerts
    ADD CONSTRAINT stock_alerts_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.product_variants(id);


--
-- Name: user_notifications user_notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.user_notifications
    ADD CONSTRAINT user_notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: users users_referred_by_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_referred_by_id_fkey FOREIGN KEY (referred_by_id) REFERENCES public.users(id);


--
-- Name: whatsapp_contacts whatsapp_contacts_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.whatsapp_contacts
    ADD CONSTRAINT whatsapp_contacts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: wishlist_items wishlist_items_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.wishlist_items
    ADD CONSTRAINT wishlist_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);


--
-- Name: wishlist_items wishlist_items_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: kali
--

ALTER TABLE ONLY public.wishlist_items
    ADD CONSTRAINT wishlist_items_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- PostgreSQL database dump complete
--

\unrestrict 7eCydNWzAMPuglU2t9TKetZEQ05IKHwgiRgmQGRf6mdDFuhP3icVpyvgYeTmpoL

