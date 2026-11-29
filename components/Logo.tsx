import Image from "next/image";

/**
 * NB Courier brand lockup. The asset is a wide logo (824×305), so callers set
 * only the height and let the width follow the intrinsic aspect ratio.
 */
export function Logo({
  className = "h-10 w-auto",
  priority = false,
}: {
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src="/logonb.png"
      alt="NB Courier — Healthcare Moves. We Keep It Moving."
      width={824}
      height={305}
      priority={priority}
      sizes="(max-width: 640px) 160px, 220px"
      className={className}
    />
  );
}
