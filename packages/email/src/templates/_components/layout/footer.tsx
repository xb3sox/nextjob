import { Img, Link, Text } from "react-email";

import { env } from "../../../env";

interface FooterProps {
  readonly origin: string;
  readonly unsubscribe?: FooterUnsubscribe;
}

export const Footer = ({ origin, unsubscribe }: FooterProps) => {
  return (
    <>
      <Img
        src={`${origin}/images/logo.png`}
        alt="NextJob Logo"
        height={45}
        className="mt-12"
      />
      <Text className="text-muted-foreground max-w-[250px] leading-normal">
        <Link
          href={origin}
          className="text-muted-foreground"
          style={{ textDecoration: "underline" }}
        >
          {env.PRODUCT_NAME || "NextJob"}
        </Link>
      </Text>
      {unsubscribe && (
        <Text className="text-muted-foreground leading-normal">
          <Link
            href={unsubscribe.url}
            className="text-muted-foreground"
            style={{ textDecoration: "underline" }}
          >
            {unsubscribe.label}
          </Link>
        </Text>
      )}
      {env.EMAIL_POSTAL_ADDRESS && (
        <Text className="text-muted-foreground leading-normal">
          {env.EMAIL_POSTAL_ADDRESS}
        </Text>
      )}
    </>
  );
};

export interface FooterUnsubscribe {
  readonly url: string;
  readonly label: string;
}
